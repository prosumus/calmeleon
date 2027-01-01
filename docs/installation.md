# Installation on Kubernetes

The Helm chart in `deploy/helm` installs calmeleon together with its own PostgreSQL. How it is built is described in [Architecture](architecture.md#deployment-on-kubernetes).

> **Not ready for real use yet.** There are no automatic backups before [#22](https://github.com/prosumus/calmeleon/issues/22).

## What you need

- Kubernetes 1.30 or newer with nodes of the type `linux/amd64`, and [Helm](https://helm.sh/docs/intro/install/) 3 or 4
- A storage class, for the database
- An Ingress controller or a Gateway that is set up, and a host name that leads to it
- A certificate for the host name, for example from [cert-manager](https://cert-manager.io/)
- A network plugin that enforces NetworkPolicies. Without one they have no effect, and any pod can try to reach the database

## Install

1. Get the chart: `git clone https://github.com/prosumus/calmeleon.git`. There are no releases yet, so the chart and the image come from the same commit on `main`.
2. Write the settings of your installation into a file `my-values.yaml`, outside the repository:

   ```yaml
   host: calendar.example.org
   image:
     tag: sha-… # the full ID of the commit: git rev-parse HEAD
   ingress:
     enabled: true
     className: traefik # kubectl get ingressclass
   tls:
     clusterIssuer: letsencrypt # your ClusterIssuer of cert-manager
   ```

3. Install. The command returns when everything runs:

   ```sh
   helm upgrade --install calmeleon deploy/helm \
     --namespace calmeleon --create-namespace --values my-values.yaml --wait
   ```

4. Read the setup code. The first login needs it, so that no stranger can set the password of `admin`:

   ```sh
   kubectl --namespace calmeleon get secret calmeleon \
     --output jsonpath='{.data.SETUP_CODE}' | base64 --decode
   ```

5. Open `/admin` on the website, enter the code and choose a password. How to create more users and what to do if all admins forgot their password is in the [README](../README.md#setting-up-the-login).

Names of objects contain the release name. This page assumes `calmeleon`.

## Settings

All settings with their defaults are in [`values.yaml`](../deploy/helm/values.yaml). Helm refuses unknown settings. The important ones:

| Setting | Meaning |
|---|---|
| `host` | Host name of the website. Required |
| `image.tag` or `image.digest` | Version to install. Required. Every commit on `main` has the tag `sha-` and its full ID. The tag `main` moves, so pods could run different versions |
| `ingress.enabled`, `ingress.className`, `ingress.annotations` | Reach the website through an Ingress |
| `httpRoute.enabled`, `httpRoute.parentRefs` | Instead through a Gateway, such as `[{name: public, namespace: gateway}]`. The Gateway has the certificate |
| `tls.clusterIssuer` | Get the certificate of the Ingress from cert-manager |
| `tls.secretName` | Or use a certificate of your own, from this Secret |
| `tls.enabled` | `false` for a trial without https |
| `postgresql.storage.size`, `postgresql.storage.className` | Volume of the database. Most classes cannot make it smaller, some not larger; Helm cannot change either afterwards |
| `web.replicas` | Website pods, 2 by default |
| `nodeSelector`, `tolerations`, `affinity` | Where the pods run, including the database. A volume of the class `local-path` stays on the node where the database started first |
| `suggestions.enabled` | Whether the [language model](machine-learning.md) in the image reads the published events. It needs up to 420 MB more memory in the worker pod while it works, and nothing leaves the cluster |
| `networkPolicy.webFrom` | Who may reach the website pods directly, such as only the namespace of the Ingress controller |

The Ingress controller or the Gateway must set `X-Forwarded-For` or append the address of the visitor to it, because failed logins are counted per address. It must also pass on the host name.

### Secrets

The chart generates all secrets at the first installation and keeps them in the Secret `calmeleon`. That needs access to the cluster while rendering. Tools that only render templates, such as Argo CD, would generate new ones each time. For them, and if you manage secrets yourself, create a Secret and name it in `secrets.existingSecret`:

| Key | Value |
|---|---|
| `AUTH_SECRET` | At least 32 random characters. Changing it ends all sessions |
| `SETUP_CODE` | At least 16 random characters |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` | `openssl rand -base64 32` |
| `DATABASE_PASSWORD`, `POSTGRES_PASSWORD` | For the database of the chart: passwords of the application and of the superuser. Only letters and digits. Changing them here does not change them in an existing database |
| `DATABASE_URL` | For an external database, instead of the two passwords |

### An external database

You need PostgreSQL 15 or newer and an empty database whose owner is the user of calmeleon.

```yaml
postgresql:
  enabled: false
externalDatabase:
  url: postgresql://user:password@db.example.org:5432/calmeleon
  port: 5432 # for the NetworkPolicy
```

Encode special characters in the password as in any URL. Turning `postgresql` off later does not move the data, and deletes the database pod but not its volume.

## Update

Back up first. Then fetch the new commit, set its ID in `image.tag`, and run the command from step 3 again. The Job `calmeleon-migrate-<revision>` updates the database, and the new pods wait for it. Until then the previous ones keep working. If something goes wrong:

```sh
kubectl --namespace calmeleon get pods,jobs
kubectl --namespace calmeleon logs job/calmeleon-migrate-<revision>
```

A failed migration changes nothing. `helm rollback calmeleon` returns to the previous version. The database keeps its new schema, with which the previous version also works, but not older ones.

The chart never moves the database to another major version of PostgreSQL. Do not change `postgresql.image` to another major version or another operating system: both need a dump and a restore.

## Backup by hand

```sh
kubectl --namespace calmeleon exec calmeleon-postgresql-0 -- \
  pg_dump --username postgres --format custom calmeleon > calmeleon.dump
```

Keep the Secret `calmeleon` as well, in a safe place.

## Uninstall

`helm uninstall calmeleon --namespace calmeleon` keeps the volume of the database and the generated Secret. Installing again under the same name continues with the same data. To delete everything for good, including all data:

```sh
kubectl --namespace calmeleon delete pvc data-calmeleon-postgresql-0
kubectl --namespace calmeleon delete secret calmeleon
```
