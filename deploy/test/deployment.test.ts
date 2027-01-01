import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { afterAll, afterEach, beforeAll, expect, test } from "vitest";

import { createPreviousVersion } from "../../packages/db/test/support/previous-version.ts";

/** Kubernetes version to test with. */
const NODE_IMAGE = "kindest/node:v1.34.11";
const POSTGRES_IMAGE = "docker.io/library/postgres:18-trixie";
const HELM_IMAGE = "docker.io/alpine/helm:4.3.3";
const S3_IMAGE = "docker.io/versity/versitygw:v1.12.0";

const chart = fileURLToPath(new URL("../helm", import.meta.url));
const cluster = `calmeleon-${randomBytes(3).toString("hex")}`;
const namespace = "calendar";
let directory: string;
let kubeconfig: string;

async function run(command: string, ...args: string[]): Promise<string> {
  const { stdout } = await promisify(execFile)(command, args, {
    env: { ...process.env, KUBECONFIG: kubeconfig },
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout.trim();
}
const kubectl = (...args: string[]) => run("kubectl", "--namespace", namespace, ...args);

/** Installs or upgrades the chart and waits until everything runs. */
const install = (tag: string, ...args: string[]) =>
  run(
    "helm",
    ...["upgrade", "--install", "calmeleon", chart, "--namespace", namespace],
    ...["--wait", "--timeout", "4m", "--set", "host=calendar.example.org"],
    ...["--set", "image.repository=docker.io/library/calmeleon", "--set", `image.tag=${tag}`],
    ...["--set", "ingress.enabled=true", ...args],
  );

/** Runs SQL in the database of the chart, as the user of the application. */
const sql = (query: string) =>
  kubectl(
    ...["exec", "calmeleon-postgresql-0", "--", "sh", "-c"],
    ...['PGPASSWORD=$DATABASE_PASSWORD psql -h 127.0.0.1 -U calmeleon -qAt -c "$1"', "sh", query],
  );

/** Runs JavaScript in a pod of a component. */
const inPod = (workload: string, script: string) =>
  kubectl(
    "exec",
    workload,
    "--container",
    workload.split(/[-/]/).at(-1)!,
    "--",
    "node",
    "-e",
    script,
  );

const connects = (host: string, port: number) => `
  const socket = require("net").connect({ host: "${host}", port: ${port}, timeout: 4000 });
  const end = (result) => { console.log(result); process.exit(); };
  socket.on("connect", () => end("open")).on("timeout", () => end("blocked"))
    .on("error", (error) => end(error.code));`;

/** An image whose schema is the one before the last migration. Its code may need the new one. */
async function buildPreviousImage(): Promise<void> {
  const previous = await createPreviousVersion();
  try {
    await writeFile(
      join(previous, "Dockerfile"),
      "FROM calmeleon:test\nUSER 0\nRUN rm -rf db\nCOPY migrations db/migrations\nCOPY prisma db/prisma\nUSER 1000:1000\n",
    );
    await run("docker", "build", "--tag", "calmeleon:previous", previous);
  } finally {
    await rm(previous, { recursive: true });
  }
}

/** The newest version as CI publishes it: the same image under two tags. */
async function buildNewestImage(): Promise<void> {
  const context = join(directory, "newest");
  await mkdir(context);
  await writeFile(
    join(context, "Dockerfile"),
    "FROM calmeleon:test\nUSER 0\nRUN echo newest > version\nUSER 1000:1000\n",
  );
  await run("docker", "build", "--tag", "calmeleon:main", "--tag", "calmeleon:newest", context);
}

/** Copies images into the cluster, which then needs no registry. */
async function loadImages(...images: string[]): Promise<void> {
  const archive = join(directory, "images.tar");
  // Without the platform, the archive lists others whose content is missing.
  const platform = `linux/${process.arch === "x64" ? "amd64" : process.arch}`;
  await run("docker", "save", "--platform", platform, "--output", archive, ...images);
  await run("kind", "load", "image-archive", archive, "--name", cluster);
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "calmeleon-deployment-"));
  kubeconfig = join(directory, "kubeconfig");
  await Promise.all([
    run(
      "kind",
      ...["create", "cluster", "--name", cluster, "--image", NODE_IMAGE, "--wait", "2m"],
      // For computers that need special settings
      ...(process.env["KIND_CONFIG"] ? ["--config", process.env["KIND_CONFIG"]] : []),
    ),
    run("docker", "pull", POSTGRES_IMAGE),
    run("docker", "pull", S3_IMAGE),
    run("docker", "pull", HELM_IMAGE),
    buildPreviousImage(),
    buildNewestImage(),
  ]);
  await loadImages(
    "calmeleon:test",
    "calmeleon:previous",
    "calmeleon:main",
    "calmeleon:newest",
    POSTGRES_IMAGE,
    S3_IMAGE,
    HELM_IMAGE,
  );
  await run("kubectl", "create", "namespace", namespace);
  // The strictest standard of Kubernetes: a pod that violates it is refused.
  await run(
    "kubectl",
    ...["label", "namespace", namespace, "pod-security.kubernetes.io/enforce=restricted"],
  );
});

afterAll(async () => {
  await run("kind", "delete", "cluster", "--name", cluster);
  await rm(directory, { recursive: true });
});

// Shows why a pod did not start, because the cluster is gone afterwards.
afterEach(async ({ task }) => {
  if (task.result?.state !== "fail") return;
  for (const args of [
    ["get", "pods,jobs,pvc", "--all-namespaces", "--output", "wide"],
    ["get", "events", "--all-namespaces", "--sort-by=.lastTimestamp"],
    [
      "logs",
      "--selector=app.kubernetes.io/name=calmeleon",
      "--all-containers",
      "--prefix",
      "--ignore-errors",
    ],
  ]) {
    console.error(await kubectl(...args).catch(String));
  }
});

// The tests build on each other, like the life of an installation.

test("installs into an empty cluster", async () => {
  await install("previous");

  // The application is not a superuser of the database.
  expect(await sql("SELECT rolsuper FROM pg_roles WHERE rolname = current_user")).toBe("f");

  await sql(`INSERT INTO "OrgUnit" (id, slug, name, "createdAt", "updatedAt")
    VALUES (gen_random_uuid(), 'kept', 'Kept', now(), now())`);
});

test("an upgrade applies the new migration before the new pods start", async () => {
  const migrations = async () =>
    Number(await sql("SELECT count(*) FROM prisma.ledger WHERE space = 'app'"));
  const secrets = () => kubectl("get", "secret", "calmeleon", "--output", "jsonpath={.data}");
  const [before, secretsBefore] = [await migrations(), await secrets()];

  await install("test");

  expect(await migrations()).toBe(before + 1);
  expect(await secrets()).toBe(secretsBefore);
  const migrated = Number(
    await sql("SELECT extract(epoch FROM max(created_at)) FROM prisma.ledger"),
  );
  const started = await kubectl(
    ...["get", "pods", "--selector", "app.kubernetes.io/component in (web, worker)", "--output"],
    `jsonpath={range .items[?(@.spec.containers[0].image=="docker.io/library/calmeleon:test")]}{.status.containerStatuses[0].state.running.startedAt}{"\\n"}{end}`,
  );
  expect(started.split("\n")).toHaveLength(3);
  for (const time of started.split("\n")) {
    // Kubernetes cuts the time to seconds.
    expect(Date.parse(time) / 1000).toBeGreaterThanOrEqual(Math.floor(migrated));
  }
});

// Not before the upgrade: the previous image has only the previous schema, but the code of today.
test("the website shows the calendar", async () => {
  const page = await inPod(
    "deployment/calmeleon-web",
    `fetch("http://127.0.0.1:3000/").then(async (r) => console.log(r.status, await r.text()))`,
  );
  expect(page).toMatch(/^200 .*calmeleon/is);
});

test("the login waits for the first password", async () => {
  const login = await inPod(
    "deployment/calmeleon-web",
    `fetch("http://127.0.0.1:3000/login").then(async (r) => console.log(r.status, await r.text()))`,
  );
  expect(login).toMatch(/^200 .*name="code"/s);
});

test("the language model in the image works within the limits of the pod", async () => {
  const size = await inPod(
    "deployment/calmeleon-worker",
    `const model = require("child_process").fork(
       "worker/dist/embed.js", [process.env.MODEL_DIR], { serialization: "advanced" });
     model.on("message", ({ vectors, error }) => {
       console.log(error ?? vectors[0].length);
       process.exit();
     });
     model.send(["Concert"]);`,
  );
  expect(size).toBe("384");
});

test("only calmeleon reaches the database, and the website reaches nothing else", async () => {
  await kubectl("run", "stranger", "--image=calmeleon:test", "--overrides", stranger());
  await kubectl("wait", "--for=condition=Ready", "pod/stranger", "--timeout=1m");
  const address = await kubectl("get", "pod/stranger", "--output", "jsonpath={.status.podIP}");
  const database = connects("calmeleon-postgresql", 5432);
  const elsewhere = connects(address, 8000);

  expect(await inPod("deployment/calmeleon-web", database)).toBe("open");
  expect(await inPod("deployment/calmeleon-web", elsewhere)).toBe("blocked");
  // The worker may reach the internet, but not other pods.
  expect(await inPod("deployment/calmeleon-worker", elsewhere)).toBe("blocked");
  expect(await inPod("pod/stranger", elsewhere)).toBe("open");
  expect(await inPod("pod/stranger", database)).toBe("blocked");

  await kubectl("delete", "pod", "stranger", "--now");
});

/** A pod in the same namespace that does not belong to calmeleon and listens on port 8000. */
function stranger(): string {
  return JSON.stringify({
    spec: {
      securityContext: { runAsNonRoot: true, seccompProfile: { type: "RuntimeDefault" } },
      containers: [
        {
          name: "stranger",
          image: "docker.io/library/calmeleon:test",
          command: ["node", "-e", "require('net').createServer().listen(8000)"],
          securityContext: { allowPrivilegeEscalation: false, capabilities: { drop: ["ALL"] } },
        },
      ],
    },
  });
}

test("a backup goes to S3 and comes back", async () => {
  const storage = ["--namespace", "storage"];
  await run("kubectl", "create", "namespace", "storage");
  await run(
    "kubectl",
    ...[...storage, "run", "s3", `--image=${S3_IMAGE}`, "--port=7070", "--expose"],
    ...["--env=ROOT_ACCESS_KEY=test-access", "--env=ROOT_SECRET_KEY=test-secret", "--command"],
    ...["--", "sh", "-c", "mkdir -p /data/backups && exec versitygw posix /data"],
  );
  await run("kubectl", ...storage, "wait", "--for=condition=Ready", "pod/s3", "--timeout=1m");
  await kubectl(
    ...["create", "secret", "generic", "calmeleon-backup"],
    ...["--from-literal=AWS_ACCESS_KEY_ID=test-access"],
    "--from-literal=AWS_SECRET_ACCESS_KEY=test-secret",
  );
  await install(
    "test",
    ...["--set", "backup.enabled=true", "--set", "backup.s3.bucket=backups"],
    ...["--set", "backup.s3.endpoint=http://s3.storage:7070"],
  );
  const start = async (cronJob: string, name: string, result: string) => {
    await kubectl("create", "job", `--from=cronjob/calmeleon-${cronJob}`, name);
    await kubectl("wait", `--for=condition=${result}`, `job/${name}`, "--timeout=2m");
  };
  const scale = async (web: number, worker: number) => {
    await kubectl("scale", "deployment/calmeleon-web", `--replicas=${web}`);
    await kubectl("scale", "deployment/calmeleon-worker", `--replicas=${worker}`);
  };
  const unitNames = () => sql(`SELECT name FROM "OrgUnit"`);

  await start("backup", "backup-1", "Complete");
  await sql(`UPDATE "OrgUnit" SET name = 'Spoilt'; CREATE TABLE later (id int)`);

  // While the application uses the database, nothing is restored.
  await start("restore", "restore-1", "Failed");
  expect(await kubectl("logs", "job/restore-1", "--container=restore")).toContain("is in use");
  expect(await unitNames()).toBe("Spoilt");

  await scale(0, 0);
  await kubectl(
    ...["wait", "--for=delete", "pod", "--timeout=1m", "--selector"],
    "app.kubernetes.io/component in (web, worker)",
  );
  await start("restore", "restore-2", "Complete");
  expect(await unitNames()).toBe("Kept");
  expect(await sql("SELECT to_regclass('later') IS NULL")).toBe("t");

  // The website and the worker accept the restored database, and it can be backed up again.
  await scale(2, 1);
  await kubectl("rollout", "status", "deployment/calmeleon-web", "--timeout=2m");
  await kubectl("rollout", "status", "deployment/calmeleon-worker", "--timeout=2m");
  await start("backup", "backup-2", "Complete");
});

test("installs a new version by itself", async () => {
  await install("test", "--reuse-values", "--set", "autoUpdate.enabled=true");
  const installed = () =>
    kubectl(
      ...["get", "deployment/calmeleon-web", "--output"],
      "jsonpath={.spec.template.spec.containers[0].image}",
    );
  const update = async (name: string) => {
    const job = await kubectl(
      ...["create", "job", "--from=cronjob/calmeleon-update", name],
      ...["--dry-run=client", "--output", "json"],
    );
    const file = join(directory, `${name}.json`);
    // The cluster of the test has no registry.
    await writeFile(file, job.replace('"Always"', '"IfNotPresent"'));
    await kubectl("apply", "--filename", file);
    await kubectl("wait", "--for=condition=Complete", `job/${name}`, "--timeout=3m");
    return kubectl("logs", `job/${name}`);
  };

  expect(await update("update-1")).toContain("Updated to newest");
  expect(await installed()).toBe("docker.io/library/calmeleon:newest");
  expect(await sql(`SELECT name FROM "OrgUnit"`)).toBe("Kept");
  expect(await update("update-2")).toContain("newest is the newest version");

  // The next tests continue without it.
  await install("test", "--reuse-values", "--set", "autoUpdate.enabled=false");
});

test("the data survives a restart of the database", async () => {
  const pod = ["pod/calmeleon-postgresql-0", "--output", "jsonpath={.metadata.uid}"];
  const before = await kubectl("get", ...pod);

  await kubectl("delete", "pod", "calmeleon-postgresql-0");
  await kubectl("rollout", "status", "statefulset/calmeleon-postgresql", "--timeout=2m");

  expect(await kubectl("get", ...pod)).not.toBe(before);
  expect(await sql(`SELECT name FROM "OrgUnit"`)).toBe("Kept");
});

test("the data survives uninstalling and installing again", async () => {
  await run("helm", "uninstall", "calmeleon", "--namespace", namespace, "--wait");
  expect(await kubectl("get", "statefulsets,deployments", "--output", "name")).toBe("");

  await install("test");

  expect(await sql(`SELECT name FROM "OrgUnit"`)).toBe("Kept");
});

test("an external database is used instead", async () => {
  const other = ["--namespace", "external"];
  await run("kubectl", "create", "namespace", "external");
  await run(
    "kubectl",
    ...[...other, "run", "db", "--port=5432", "--expose"],
    ...[`--image=${POSTGRES_IMAGE}`, "--env=POSTGRES_PASSWORD=external"],
  );

  await run(
    "helm",
    ...["install", "calmeleon", chart, ...other, "--wait", "--timeout", "4m"],
    ...["--set", "host=calendar.example.org", "--set", "web.replicas=1"],
    ...["--set", "image.repository=docker.io/library/calmeleon", "--set", "image.tag=test"],
    ...["--set", "postgresql.enabled=false"],
    ...["--set", "externalDatabase.url=postgresql://postgres:external@db:5432/postgres"],
  );

  expect(await run("kubectl", ...other, "get", "statefulsets", "--output", "name")).toBe("");
});
