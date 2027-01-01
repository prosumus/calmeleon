import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, describe, expect, test } from "vitest";
import { parseAllDocuments, stringify } from "yaml";

const chart = fileURLToPath(new URL("../helm", import.meta.url));
const directory = mkdtempSync(join(tmpdir(), "calmeleon-chart-"));
afterAll(() => rmSync(directory, { recursive: true }));

type Values = Record<string, unknown>;
interface Container {
  image: string;
  env?: { name: string; value?: string; valueFrom?: { secretKeyRef: { key: string } } }[];
  securityContext: object;
  startupProbe?: object;
  readinessProbe?: object;
  livenessProbe?: object;
}
interface PodSpec {
  containers: Container[];
  initContainers?: Container[];
  securityContext: object;
  nodeSelector?: object;
  automountServiceAccountToken: boolean;
}
interface Resource {
  kind: string;
  metadata: { name: string; annotations?: Record<string, string> };
  data?: Record<string, string>;
  spec: {
    template?: { spec: PodSpec };
    jobTemplate?: { spec: { template: { spec: PodSpec } } };
    replicas?: number;
    [key: string]: unknown;
  };
}

const required = { host: "calendar.example.org", image: { tag: "1" } };

function helm(values: Values) {
  const file = join(directory, "values.yaml");
  writeFileSync(file, stringify({ ...required, ...values }));
  return spawnSync("helm", ["template", "calmeleon", chart, "--values", file], {
    encoding: "utf8",
  });
}

function render(values: Values = {}): Resource[] {
  const { status, stdout, stderr } = helm(values);
  if (status !== 0) throw new Error(stderr);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Resource | null)
    .filter((resource) => resource !== null);
}

const find = (resources: Resource[], kind: string, name: string) =>
  resources.find((resource) => resource.kind === kind && resource.metadata.name === name);
const pods = (resources: Resource[]) =>
  resources.flatMap(({ spec }) => {
    const template = spec?.template ?? spec?.jobTemplate?.spec.template;
    return template ? [template.spec] : [];
  });
const names = (resources: Resource[], kind: string) =>
  resources.filter((resource) => resource.kind === kind).map(({ metadata }) => metadata.name);
const web = (resources: Resource[]) =>
  find(resources, "Deployment", "calmeleon-web")!.spec.template!.spec;
const backup = { enabled: true, s3: { bucket: "backups" } };
const env = (container: Container) =>
  Object.fromEntries(
    container.env!.map(({ name, value, valueFrom }) => [name, value ?? valueFrom?.secretKeyRef]),
  );

test("the chart passes helm lint", () => {
  const file = join(directory, "lint.yaml");
  writeFileSync(file, stringify(required));
  execFileSync("helm", ["lint", "--strict", chart, "--values", file]);
});

describe("defaults", () => {
  const resources = render();

  test("do not back up", () => {
    expect(names(resources, "CronJob")).toEqual([]);
  });

  test("install the website, the worker, the migration and the database", () => {
    expect(names(resources, "Deployment")).toEqual(["calmeleon-web", "calmeleon-worker"]);
    expect(names(resources, "Job")).toEqual(["calmeleon-migrate-1"]);
    expect(names(resources, "StatefulSet")).toEqual(["calmeleon-postgresql"]);
    expect(names(resources, "PodDisruptionBudget")).toEqual(["calmeleon-web"]);
    expect(names(resources, "Ingress")).toEqual([]);
    expect(names(resources, "HTTPRoute")).toEqual([]);
  });

  test("every pod runs without root, rights and a writable file system", () => {
    const all = pods(render({ backup, autoUpdate: { enabled: true } }));
    expect(all).toHaveLength(7);
    // Only the update talks to Kubernetes.
    expect(all.filter((pod) => pod.automountServiceAccountToken)).toHaveLength(1);
    for (const pod of all) {
      expect(pod.securityContext).toMatchObject({
        runAsNonRoot: true,
        seccompProfile: { type: "RuntimeDefault" },
      });
      for (const container of [...pod.containers, ...(pod.initContainers ?? [])]) {
        expect(container.securityContext).toEqual({
          allowPrivilegeEscalation: false,
          readOnlyRootFilesystem: true,
          capabilities: { drop: ["ALL"] },
        });
      }
    }
  });

  test("every long-running container has probes", () => {
    const containers = resources
      .filter(({ kind }) => kind === "Deployment" || kind === "StatefulSet")
      .flatMap(({ spec }) => spec.template!.spec.containers);
    expect(containers).toHaveLength(3);
    for (const container of containers) {
      expect(container).toMatchObject({
        startupProbe: expect.anything() as object,
        readinessProbe: expect.anything() as object,
        livenessProbe: expect.anything() as object,
      });
    }
  });

  test("the secrets are generated, and kept with the volume of the database", () => {
    const secret = find(resources, "Secret", "calmeleon")!;
    const length = (key: string) => Buffer.from(secret.data![key]!, "base64").toString().length;

    expect(secret.metadata.annotations).toEqual({ "helm.sh/resource-policy": "keep" });
    expect(length("AUTH_SECRET")).toBeGreaterThanOrEqual(32);
    expect(length("SETUP_CODE")).toBeGreaterThanOrEqual(16);
    expect(
      Buffer.from(
        Buffer.from(secret.data!["NEXT_SERVER_ACTIONS_ENCRYPTION_KEY"]!, "base64").toString(),
        "base64",
      ),
    ).toHaveLength(32);
    expect(Object.keys(secret.data!)).not.toContain("DATABASE_URL");
  });

  test("each component has its own network policy", () => {
    expect(names(resources, "NetworkPolicy").sort()).toEqual(
      ["migrate", "postgresql", "web", "worker"].map((name) => `calmeleon-${name}`),
    );
    const reachesInternet = resources
      .filter((resource) => JSON.stringify(resource).includes('"cidr":"0.0.0.0/0"'))
      .map(({ metadata }) => metadata.name);
    expect(reachesInternet).toEqual(["calmeleon-worker"]);
  });
});

describe("host and TLS", () => {
  test("an Ingress with a certificate from cert-manager", () => {
    const resources = render({
      ingress: { enabled: true, className: "public", annotations: { "example.org/a": "b" } },
      tls: { clusterIssuer: "issuer" },
    });

    const { metadata, spec } = find(resources, "Ingress", "calmeleon")!;
    expect(metadata.annotations).toEqual({
      "example.org/a": "b",
      "cert-manager.io/cluster-issuer": "issuer",
    });
    expect(spec).toMatchObject({
      ingressClassName: "public",
      tls: [{ hosts: ["calendar.example.org"], secretName: "calmeleon-tls" }],
      rules: [{ host: "calendar.example.org" }],
    });
    expect(env(web(resources).containers[0]!)["APP_URL"]).toBe("https://calendar.example.org");
  });

  test("a certificate of one's own", () => {
    const resources = render({ ingress: { enabled: true }, tls: { secretName: "mine" } });
    const { metadata, spec } = find(resources, "Ingress", "calmeleon")!;
    expect(metadata.annotations).toBeUndefined();
    expect(spec).toMatchObject({ tls: [{ secretName: "mine" }] });
  });

  test("without TLS", () => {
    const resources = render({ ingress: { enabled: true }, tls: { enabled: false } });
    expect(find(resources, "Ingress", "calmeleon")!.spec).not.toHaveProperty("tls");
    expect(env(web(resources).containers[0]!)["APP_URL"]).toBe("http://calendar.example.org");
  });

  test("an HTTPRoute", () => {
    const resources = render({
      httpRoute: { enabled: true, parentRefs: [{ name: "public", namespace: "gateway" }] },
    });
    expect(names(resources, "Ingress")).toEqual([]);
    expect(find(resources, "HTTPRoute", "calmeleon")!.spec).toEqual({
      parentRefs: [{ name: "public", namespace: "gateway" }],
      hostnames: ["calendar.example.org"],
      rules: [{ backendRefs: [{ name: "calmeleon-web", port: 80 }] }],
    });
  });
});

describe("database", () => {
  test("size and class of the volume", () => {
    const storage = (values: Values) =>
      find(render(values), "StatefulSet", "calmeleon-postgresql")!.spec["volumeClaimTemplates"];

    expect(storage({})).not.toMatchObject([
      { spec: { storageClassName: expect.anything() as string } },
    ]);
    expect(storage({ postgresql: { storage: { size: "20Gi", className: "fast" } } })).toMatchObject(
      [{ spec: { storageClassName: "fast", resources: { requests: { storage: "20Gi" } } } }],
    );
  });

  test("an external database replaces the one of the chart", () => {
    const url = "postgresql://user:password@db.example.org:6432/calmeleon";
    const resources = render({
      postgresql: { enabled: false },
      externalDatabase: { url, port: 6432 },
    });

    expect(names(resources, "StatefulSet")).toEqual([]);
    expect(names(resources, "NetworkPolicy")).not.toContain("calmeleon-postgresql");
    const { data } = find(resources, "Secret", "calmeleon")!;
    expect(Buffer.from(data!["DATABASE_URL"]!, "base64").toString()).toBe(url);
    expect(data).not.toHaveProperty("DATABASE_PASSWORD");
    expect(env(web(resources).containers[0]!)["DATABASE_URL"]).toEqual({
      name: "calmeleon",
      key: "DATABASE_URL",
    });
    expect(JSON.stringify(find(resources, "NetworkPolicy", "calmeleon-web"))).toContain("6432");
  });
});

describe("backup", () => {
  const cronJob = (resources: Resource[], name: string) =>
    find(resources, "CronJob", `calmeleon-${name}`)!.spec;
  const upload = (resources: Resource[]) =>
    pods([{ ...resources[0]!, spec: cronJob(resources, "backup") }])[0]!;
  const ports = (resources: Resource[]) =>
    (
      find(resources, "NetworkPolicy", "calmeleon-backup")!.spec["egress"] as {
        to?: unknown;
        ports: { port: number }[];
      }[]
    ).at(-1);

  test("runs daily, and restoring only on demand", () => {
    const resources = render({ backup });
    expect(cronJob(resources, "backup")).toMatchObject({
      schedule: "15 2 * * *",
      concurrencyPolicy: "Forbid",
    });
    expect(cronJob(resources, "backup")["suspend"]).toBeUndefined();
    expect(cronJob(resources, "restore")["suspend"]).toBe(true);
  });

  test("passes on the storage and takes the keys from a Secret", () => {
    const s3 = { bucket: "backups", prefix: "a/", region: "eu", pathStyle: false };
    const resources = render({ backup: { ...backup, s3, copies: 7 } });
    expect(env(upload(resources).containers[0]!)).toMatchObject({
      S3_BUCKET: "backups",
      S3_PREFIX: "a/",
      S3_REGION: "eu",
      S3_PATH_STYLE: "false",
      BACKUP_COPIES: "7",
      AWS_ACCESS_KEY_ID: { name: "calmeleon-backup", key: "AWS_ACCESS_KEY_ID" },
      AWS_SECRET_ACCESS_KEY: { name: "calmeleon-backup", key: "AWS_SECRET_ACCESS_KEY" },
    });
    const own = render({ backup: { ...backup, existingSecret: "mine" } });
    expect(env(upload(own).containers[0]!)["AWS_ACCESS_KEY_ID"]).toMatchObject({ name: "mine" });
  });

  test.each([
    ["", 443],
    ["https://s3.example.org", 443],
    ["http://s3.example.org/", 80],
    ["http://minio.storage:9000", 9000],
  ])("may reach the port of the storage at '%s'", (endpoint, port) => {
    const resources = render({ backup: { ...backup, s3: { bucket: "backups", endpoint } } });
    expect(ports(resources)).toEqual({ ports: [{ port }] });
  });
});

describe("automatic updates", () => {
  const autoUpdate = { enabled: true };

  test("are off by default, and nothing has rights in the cluster", () => {
    const resources = render({ backup });
    expect(names(resources, "CronJob")).not.toContain("calmeleon-update");
    expect(names(resources, "RoleBinding")).toEqual([]);
    expect(names(resources, "ServiceAccount")).toEqual([]);
  });

  test("take the chart from the newest image and have rights only in the namespace", () => {
    const resources = render({ backup, autoUpdate });
    const [pod] = pods([find(resources, "CronJob", "calmeleon-update")!]);
    expect(pod!.initContainers![0]!.image).toBe("ghcr.io/prosumus/calmeleon:main");
    expect(env(pod!.containers[0]!)["INSTALLED"]).toBe("1");
    expect(names(resources, "RoleBinding")).toEqual(["calmeleon-update"]);
    expect(names(resources, "ClusterRoleBinding")).toEqual([]);
  });

  test("a backup of its own is made before every update", () => {
    const migrate = (values: Values) =>
      find(render(values), "Job", "calmeleon-migrate-1")!.spec.template!.spec;
    expect(migrate({}).initContainers).toBeUndefined();
    const [, upload] = migrate({ backup }).initContainers!;
    expect(env(upload!)["S3_PREFIX"]).toBe("updates/");
  });
});

describe("monitoring", () => {
  const workerPolicy = (resources: Resource[]) =>
    find(resources, "NetworkPolicy", "calmeleon-worker")!.spec["ingress"];
  const alerts = (resources: Resource[]) => {
    const { groups } = find(resources, "PrometheusRule", "calmeleon")!.spec as unknown as {
      groups: { rules: { alert: string; expr: string }[] }[];
    };
    return Object.fromEntries(groups[0]!.rules.map(({ alert, expr }) => [alert, expr]));
  };

  test("is off by default, and nobody reaches the worker", () => {
    const resources = render();
    expect(names(resources, "PodMonitor")).toEqual([]);
    expect(names(resources, "PrometheusRule")).toEqual([]);
    expect(workerPolicy(resources)).toBeUndefined();
  });

  test("lets Prometheus read the metrics", () => {
    const from = [{ namespaceSelector: { matchLabels: { name: "monitoring" } } }];
    const resources = render({ monitoring: { enabled: true, labels: { release: "a" }, from } });
    expect(find(resources, "PodMonitor", "calmeleon")!.metadata).toMatchObject({
      labels: { release: "a" },
    });
    expect(workerPolicy(resources)).toEqual([{ ports: [{ port: "health" }], from }]);
  });

  test("has alerts for sources, and for backups only if they are on", () => {
    const withoutBackup = alerts(render({ monitoring: { enabled: true } }));
    expect(withoutBackup["CalmeleonSourceFailing"]).toBe(
      'calmeleon_source_failures{namespace="default",pod=~"calmeleon-worker-.*"} >= 3',
    );
    expect(withoutBackup).not.toHaveProperty("CalmeleonBackupFailed");

    const withBackup = alerts(render({ monitoring: { enabled: true }, backup }));
    expect(withBackup["CalmeleonBackupFailed"]).toContain('job_name=~"calmeleon-backup-.*"');
    expect(withBackup["CalmeleonBackupOld"]).toContain('cronjob="calmeleon-backup"');
  });
});

test("a Secret of one's own replaces the generated one", () => {
  const resources = render({ secrets: { existingSecret: "mine" } });

  expect(names(resources, "Secret")).toEqual([]);
  expect(env(web(resources).containers[0]!)).toMatchObject({
    DATABASE_PASSWORD: { name: "mine", key: "DATABASE_PASSWORD" },
    AUTH_SECRET: { name: "mine", key: "AUTH_SECRET" },
    SETUP_CODE: { name: "mine", key: "SETUP_CODE" },
  });
});

test("a digest takes precedence over the tag", () => {
  const digest = `sha256:${"0".repeat(64)}`;
  const { containers, initContainers } = web(render({ image: { tag: "1", digest } }));
  expect([...containers, ...initContainers!].map(({ image }) => image)).toEqual(
    Array(2).fill(`ghcr.io/prosumus/calmeleon@${digest}`),
  );
});

test("one replica has no disruption budget, which would block the maintenance of a node", () => {
  expect(names(render({ web: { replicas: 1 } }), "PodDisruptionBudget")).toEqual([]);
});

test("the language model can be switched off", () => {
  const modelOf = (values?: Values) =>
    env(find(render(values), "Deployment", "calmeleon-worker")!.spec.template!.spec.containers[0]!)[
      "MODEL_DIR"
    ];

  expect(modelOf()).toBe("/app/model");
  expect(modelOf({ suggestions: { enabled: false } })).toBeUndefined();
});

test("only the worker gets the key for Google, and nobody without one", () => {
  const of = (component: "web" | "worker", geocoding?: Values) => {
    const resources = render(geocoding && { geocoding });
    const deployment = find(resources, "Deployment", `calmeleon-${component}`)!;
    return env(deployment.spec.template!.spec.containers[0]!);
  };
  const existingSecret = "google";

  expect(of("worker")).not.toHaveProperty("GOOGLE_MAPS_API_KEY");
  expect(of("web")).not.toHaveProperty("ADDRESS_LOOKUP");
  expect(of("worker", { existingSecret })).toMatchObject({ KEEP_GOOGLE_COORDINATES: "false" });
  expect(of("worker", { existingSecret, keepCoordinates: true })).toMatchObject({
    KEEP_GOOGLE_COORDINATES: "true",
  });
  expect(of("worker", { existingSecret })).toHaveProperty("GOOGLE_MAPS_API_KEY");
  expect(of("web", { existingSecret })).toMatchObject({ ADDRESS_LOOKUP: "google" });
  expect(of("web", { existingSecret })).not.toHaveProperty("GOOGLE_MAPS_API_KEY");
});

test("pods can be bound to nodes, and network policies turned off", () => {
  const resources = render({
    nodeSelector: { "kubernetes.io/hostname": "a" },
    networkPolicy: { enabled: false },
    backup,
  });
  expect(pods(resources).map(({ nodeSelector }) => nodeSelector)).toEqual(
    Array(6).fill({ "kubernetes.io/hostname": "a" }),
  );
  expect(names(resources, "NetworkPolicy")).toEqual([]);
});

test.each<[string, Values]>([
  ["/host", { host: "" }],
  ["/host", { host: "https://calendar.example.org" }],
  ["image.tag", { image: { tag: "" } }],
  ["ingres", { ingres: { enabled: true } }],
  ["not both", { ingress: { enabled: true }, httpRoute: { enabled: true } }],
  ["parentRefs", { httpRoute: { enabled: true } }],
  ["externalDatabase.url", { postgresql: { enabled: false } }],
  ["backup.s3.bucket", { backup: { enabled: true } }],
  ["backup.enabled=true", { autoUpdate: { enabled: true } }],
  ["/backup/copies", { backup: { ...backup, copies: 0 } }],
  ["postgresql.enabled=false", { externalDatabase: { url: "postgresql://db/a" } }],
  [
    "DATABASE_URL",
    {
      postgresql: { enabled: false },
      externalDatabase: { url: "postgresql://db/a" },
      secrets: { existingSecret: "mine" },
    },
  ],
])("refuses faulty values and names %s", (place, values) => {
  const { status, stderr } = helm(values);
  expect(status).not.toBe(0);
  expect(stderr).toContain(place);
});
