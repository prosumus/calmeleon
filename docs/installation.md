# Installation on Kubernetes

The Helm chart in `deploy/helm` installs calmeleon together with its own PostgreSQL. How it is built is described in [Architecture](architecture.md#deployment-on-kubernetes).

> **Turn on the [backups](#backup).** They are off at first, because they need a bucket of yours. Until then the only copy of the data is the volume of the database.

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
| `backup.enabled`, `backup.s3`, `backup.copies` | Daily [backups](#backup) to S3 |
| `autoUpdate.enabled` | Install [new versions by itself](#automatic-updates) |
| `monitoring.enabled`, `monitoring.labels` | [Metrics and alerts](#monitoring) for Prometheus |
| `web.replicas` | Website pods, 2 by default |
| `nodeSelector`, `tolerations`, `affinity` | Where the pods run, including the database. A volume of the class `local-path` stays on the node where the database started first |
| `suggestions.enabled` | Whether the [language model](machine-learning.md) in the image reads the published events. It needs up to 420 MB more memory in the worker pod while it works, and nothing leaves the cluster |
| `geocoding.existingSecret`, `geocoding.keepCoordinates` | Let editors and the worker [look up addresses at Google](#looking-up-addresses) |
| `networkPolicy.webFrom` | Who may reach the website pods directly, such as only the namespace of the Ingress controller |

Check that the website does not answer over `http://`, because passwords would be readable on the way. Traefik, for example, serves an Ingress on both ports until you name one: `ingress.annotations` with `traefik.ingress.kubernetes.io/router.entrypoints: websecure`.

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

### Looking up addresses

Editors can type the address and the coordinates of a place or an organisation by hand. With a key for Google, they can also look them up.

1. In the [Google Cloud console](https://console.cloud.google.com/google/maps-apis), create a project with billing, switch on the *Geocoding API* and create an API key. Restrict the key to this API and, if your cluster has a fixed one, to its outgoing IP address. Set a daily quota, so that a mistake cannot become expensive.
2. Store the key and name the Secret in the values:

   ```sh
   kubectl --namespace calmeleon create secret generic calmeleon-google-maps --from-literal=api-key=<key>
   ```

   ```yaml
   geocoding:
     existingSecret: calmeleon-google-maps
   ```

Only the worker gets the key. Restart it after the key changes. Google gets a query when somebody presses the button, with the address in the field or the name, and with the town. The worker also looks up by itself, once each and at most 200 a day, the addresses or coordinates of places and organisers with a UID in the feeds whose town or country is not clear ([details](architecture.md#sync-pipeline)). It sends nothing else of an event, and nothing of private events. What it costs is in Google's [price list](https://developers.google.com/maps/billing-and-pricing/pricing).

**Coordinates.** Google's [terms](https://developers.google.com/maps/documentation/geocoding/policies) allow storing the ID of a place without a limit, but coordinates for 30 days only, and restrict other content such as the address. By default calmeleon therefore keeps only the ID and a link to Google Maps; enter the coordinates by hand if you need them. `geocoding.keepCoordinates: true` stores the address and the coordinates for good and publishes them, also on the public map, which is not one of Google's. That goes beyond these terms, and whoever runs the installation is responsible for it. The columns `coordinatesFromGoogle` of `Place` and `OrgUnit` show which coordinates are concerned. Switching the setting off later does not delete them.

### An external database

You need PostgreSQL 15 or newer and an empty database whose owner is the user of calmeleon.

```yaml
postgresql:
  enabled: false
externalDatabase:
  url: postgresql://user:password@db.example.org:5432/calmeleon
  port: 5432 # for the NetworkPolicy
```

Set `postgresql.image` to the major version of your server, such as `docker.io/library/postgres:17-trixie`, if you use the [backups](#backup): they run its programs.

Encode special characters in the password as in any URL. Turning `postgresql` off later does not move the data, and deletes the database pod but not its volume.

## Update

If [backups](#backup) are on, one is made before each update; otherwise [do it by hand](#by-hand). Then fetch the new commit, set its ID in `image.tag`, and run the command from step 3 again. The Job `calmeleon-migrate-<revision>` updates the database, and the new pods wait for it. Until then the previous ones keep working. If something goes wrong:

```sh
kubectl --namespace calmeleon get pods,jobs
kubectl --namespace calmeleon logs job/calmeleon-migrate-<revision>
```

A failed migration changes nothing. `helm rollback calmeleon` returns to the previous version. The database keeps its new schema, with which the previous version also works, but not older ones.

### Automatic updates

With `autoUpdate.enabled: true`, the CronJob `calmeleon-update` looks every five minutes for the newest version of `main` that passed all checks, and installs it with your settings. This needs the [backups](#backup).

- Settings that you change with Helm are kept. Without a new `image.tag` in your file, Helm would go back to the version named there: add `--reset-then-reuse-values` and leave out `image.tag`.
- A version that does not start is tried only once. The previous pods keep running, and the next version is installed as usual. The reason is in `kubectl --namespace calmeleon logs job/<name>` of the failed Job and in the pods.
- To stay on a version, or to go back with `helm rollback`, turn the updates off first.
- The Job has the rights of the role `admin`, but only in the namespace of calmeleon. Use a namespace that contains nothing else. Everybody who can write to `main` of this repository decides what runs in your cluster.

The chart never moves the database to another major version of PostgreSQL. Do not change `postgresql.image` to another major version or another operating system: both need a dump and a restore.

## Backup

Once a day the CronJob `calmeleon-backup` dumps the database, checks that the file can be read, and stores it in an S3 bucket, at Amazon or any other provider. Then it deletes all but the newest 14 copies. Other files in the bucket are left alone. A backup is also made before every update and every change of the settings. These are in the folder `updates/`, with 14 copies of their own; if one fails, the database is not changed.

1. Create a bucket that is **not public**, if possible at another provider or place than the cluster. The files contain everything in the database, also unpublished events and private addresses of calendars. Use a key that can only list, read, write and delete in this bucket.
2. Store the key in the cluster. Typed like this, it does not stay in the history of the shell:

   ```sh
   read -r  -p "Access key: " ID && read -rs -p "Secret key: " KEY
   kubectl --namespace calmeleon create secret generic calmeleon-backup \
     --from-literal=AWS_ACCESS_KEY_ID="$ID" --from-literal=AWS_SECRET_ACCESS_KEY="$KEY"
   ```

3. Add the bucket to `my-values.yaml` and run the command of the installation again:

   ```yaml
   backup:
     enabled: true
     s3:
       bucket: my-backups
       endpoint: https://s3.example.org # leave out for Amazon
       region: us-east-1
       prefix: calmeleon/
   ```

4. Make the first backup now, and look at the result:

   ```sh
   kubectl --namespace calmeleon create job --from=cronjob/calmeleon-backup backup-now
   kubectl --namespace calmeleon wait --for=condition=Complete job/backup-now --timeout=5m
   kubectl --namespace calmeleon logs job/backup-now --all-containers
   ```

If the provider expects the name of the bucket in the host name, set `backup.s3.pathStyle: false`. The time is set with `backup.schedule` and `backup.timeZone`. To be told when a backup fails, turn on the [monitoring](#monitoring); `kubectl --namespace calmeleon get cronjob calmeleon-backup` shows the last run.

The backup does not contain the Secret `calmeleon`. Without it, a new installation generates other secrets, and everybody has to log in again.

### Restore

Restoring replaces everything in the database. It happens in one transaction, so if it fails, the database stays as it was. After the loss of the cluster, first [install](#install) calmeleon with the same `backup` settings.

1. To restore another backup than the newest, set its file name without the prefix in `backup.restoreFrom`, such as `updates/calmeleon-….dump`, and run the command of the installation again.
2. Stop the website and the worker. While they run, the Job refuses to work:

   ```sh
   kubectl --namespace calmeleon scale deployment/calmeleon-web deployment/calmeleon-worker --replicas=0
   kubectl --namespace calmeleon wait --for=delete pod --timeout=2m \
     --selector 'app.kubernetes.io/component in (web, worker)'
   ```

3. Restore, and read which backup it was. Its schema is then updated to the installed version:

   ```sh
   kubectl --namespace calmeleon create job --from=cronjob/calmeleon-restore restore
   kubectl --namespace calmeleon wait --for=condition=Complete job/restore --timeout=15m
   kubectl --namespace calmeleon logs job/restore --all-containers
   ```

4. Start them again, with the number of website pods from your settings:

   ```sh
   kubectl --namespace calmeleon scale deployment/calmeleon-web --replicas=2
   kubectl --namespace calmeleon scale deployment/calmeleon-worker --replicas=1
   ```

5. Delete the Job with `kubectl --namespace calmeleon delete job restore`, and remove `backup.restoreFrom` again.

Try it once before you need it.

### By hand

Without S3, such as before an update:

```sh
kubectl --namespace calmeleon exec calmeleon-postgresql-0 -- \
  pg_dump --username postgres --format custom calmeleon > calmeleon.dump
```

## Monitoring

With the [Prometheus Operator](https://prometheus-operator.dev/) in the cluster, for example from `kube-prometheus-stack`, the chart adds what Prometheus needs to collect the metrics of the worker, and some alerts:

```yaml
monitoring:
  enabled: true
  labels:
    release: kube-prometheus-stack # what your Prometheus selects by
```

| Alert | Meaning |
|---|---|
| `CalmeleonWorkerDown` | The worker has not reported for 10 minutes |
| `CalmeleonSourceFailing` | A source failed three times in a row |
| `CalmeleonSourceStale` | A source had no good sync for a day, or for twice its interval if that is longer |
| `CalmeleonSourceHeld` | Many events vanished from a source, and an editor has to decide |
| `CalmeleonUpdateFailed` | An automatic update failed. Needs kube-state-metrics, too |
| `CalmeleonBackupFailed`, `CalmeleonBackupOld` | A backup failed, or the last good one is older than a day. Both need [kube-state-metrics](https://github.com/kubernetes/kube-state-metrics), which comes with `kube-prometheus-stack`, and expect a daily backup |

Where the alerts go is set in the Alertmanager. Without the operator, let your own Prometheus read `/metrics` on port 8080 of the worker pod and copy the alerts from [`monitoring.yaml`](../deploy/helm/templates/monitoring.yaml). With network policies, that also needs a policy of your own that allows it.

| Metric | Meaning |
|---|---|
| `calmeleon_source_last_success_timestamp_seconds` | Start of the last sync of a `source` that did not fail; 0 if there was none |
| `calmeleon_source_failures` | Syncs that failed since then |
| `calmeleon_source_interval_seconds` | How often it is synchronised |
| `calmeleon_source_held` | 1 if the last sync waits for the decision of an editor |
| `calmeleon_sync_runs_total` | Finished syncs by `outcome` since the worker started |
| `calmeleon_queue_jobs` | Jobs by `queue` and `state` |
| `calmeleon_suggestions_decided` | [Suggestions](machine-learning.md#when-suggestions-are-shown) that people decided about, by `kind` and `verdict` |

The usual metrics of a Node.js process come with them. The metrics contain the short names of the sources, but never their addresses.

## Uninstall

`helm uninstall calmeleon --namespace calmeleon` keeps the volume of the database and the generated Secret. Installing again under the same name continues with the same data. To delete everything for good, including all data:

```sh
kubectl --namespace calmeleon delete pvc data-calmeleon-postgresql-0
kubectl --namespace calmeleon delete secret calmeleon
```
