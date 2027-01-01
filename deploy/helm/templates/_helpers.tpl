{{- define "calmeleon.fullname" -}}
{{- if contains "calmeleon" .Release.Name -}}
{{- .Release.Name | trunc 40 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-calmeleon" .Release.Name | trunc 40 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{/* Labels that never change, for selectors. Call with (list $ "web"). */}}
{{- define "calmeleon.selector" -}}
{{- $root := index . 0 -}}
app.kubernetes.io/name: calmeleon
app.kubernetes.io/instance: {{ $root.Release.Name }}
app.kubernetes.io/component: {{ index . 1 }}
{{- end -}}

{{- define "calmeleon.labels" -}}
{{- $root := index . 0 -}}
{{ include "calmeleon.selector" . }}
app.kubernetes.io/managed-by: {{ $root.Release.Service }}
helm.sh/chart: {{ printf "%s-%s" $root.Chart.Name $root.Chart.Version }}
{{- end -}}

{{- define "calmeleon.image" -}}
{{- with .Values.image -}}
{{- if .digest -}}
{{ .repository }}@{{ .digest }}
{{- else -}}
{{ .repository }}:{{ .tag }}
{{- end -}}
{{- end -}}
{{- end -}}

{{- define "calmeleon.secretName" -}}
{{- .Values.secrets.existingSecret | default (include "calmeleon.fullname" .) -}}
{{- end -}}

{{/* Settings of a pod that runs the image of calmeleon or of PostgreSQL. */}}
{{- define "calmeleon.podSettings" -}}
automountServiceAccountToken: false
enableServiceLinks: false
{{- with .Values.imagePullSecrets }}
imagePullSecrets: {{- toYaml . | nindent 2 }}
{{- end }}
{{- with .Values.nodeSelector }}
nodeSelector: {{- toYaml . | nindent 2 }}
{{- end }}
{{- with .Values.tolerations }}
tolerations: {{- toYaml . | nindent 2 }}
{{- end }}
{{- with .Values.affinity }}
affinity: {{- toYaml . | nindent 2 }}
{{- end }}
{{- end -}}

{{/* Security of a pod. Call with the ID of its user. */}}
{{- define "calmeleon.podSecurity" -}}
securityContext:
  runAsNonRoot: true
  runAsUser: {{ . }}
  runAsGroup: {{ . }}
  fsGroup: {{ . }}
  fsGroupChangePolicy: OnRootMismatch
  seccompProfile: { type: RuntimeDefault }
{{- end -}}

{{- define "calmeleon.containerSecurity" -}}
securityContext:
  allowPrivilegeEscalation: false
  readOnlyRootFilesystem: true
  capabilities: { drop: [ALL] }
{{- end -}}

{{- define "calmeleon.databaseEnv" -}}
{{- if .Values.postgresql.enabled -}}
- name: DATABASE_PASSWORD
  valueFrom:
    secretKeyRef: { name: {{ include "calmeleon.secretName" . }}, key: DATABASE_PASSWORD }
- name: DATABASE_URL
  value: postgresql://calmeleon:$(DATABASE_PASSWORD)@{{ include "calmeleon.fullname" . }}-postgresql:5432/calmeleon
{{- else -}}
- name: DATABASE_URL
  valueFrom:
    secretKeyRef: { name: {{ include "calmeleon.secretName" . }}, key: DATABASE_URL }
{{- end -}}
{{- end -}}

{{/* A container that applies the migrations ("migrate") or waits for them ("wait"). */}}
{{- define "calmeleon.schemaContainer" -}}
{{- $root := index . 0 -}}
- name: {{ index . 1 }}-schema
  image: {{ include "calmeleon.image" $root }}
  imagePullPolicy: {{ $root.Values.image.pullPolicy }}
  command: [node, worker/dist/schema.js, {{ index . 1 }}, db]
  env: {{- include "calmeleon.databaseEnv" $root | nindent 4 }}
  {{- include "calmeleon.containerSecurity" $root | nindent 2 }}
  resources:
    requests: { cpu: 50m, memory: 128Mi }
    limits: { memory: 512Mi }
{{- end -}}

{{/* Most of a container with pg_dump, pg_restore and psql. */}}
{{- define "calmeleon.databaseTool" -}}
image: {{ .Values.postgresql.image }}
env: {{- include "calmeleon.databaseEnv" . | nindent 2 }}
{{ include "calmeleon.containerSecurity" . }}
resources:
  requests: { cpu: 50m, memory: 64Mi }
  limits: { memory: 512Mi }
volumeMounts:
  - { name: backup, mountPath: /backup }
{{- end -}}

{{- define "calmeleon.waitForDatabase" -}}
# A network plugin can need some seconds until it lets a new pod through.
for attempt in $(seq 30); do
  pg_isready --quiet --dbname="$DATABASE_URL" && break
  sleep 2
done
{{- end -}}

{{/* Most of a container that stores or fetches a backup. Call with (list $ "folder/"). */}}
{{- define "calmeleon.backupTool" -}}
{{- $folder := index . 1 -}}
{{- with index . 0 -}}
{{- $root := . -}}
image: {{ include "calmeleon.image" . }}
imagePullPolicy: {{ .Values.image.pullPolicy }}
env:
  {{- with .Values.backup }}
  - { name: S3_ENDPOINT, value: {{ .s3.endpoint | quote }} }
  - { name: S3_REGION, value: {{ .s3.region | quote }} }
  - { name: S3_BUCKET, value: {{ .s3.bucket | quote }} }
  - { name: S3_PREFIX, value: {{ print .s3.prefix $folder | quote }} }
  - { name: S3_PATH_STYLE, value: {{ .s3.pathStyle | quote }} }
  - { name: BACKUP_COPIES, value: {{ .copies | quote }} }
  - { name: BACKUP_NAME, value: {{ .restoreFrom | quote }} }
  {{- end }}
  {{- range list "AWS_ACCESS_KEY_ID" "AWS_SECRET_ACCESS_KEY" }}
  - name: {{ . }}
    valueFrom:
      secretKeyRef:
        name: {{ $root.Values.backup.existingSecret | default (printf "%s-backup" (include "calmeleon.fullname" $root)) }}
        key: {{ . }}
  {{- end }}
{{ include "calmeleon.containerSecurity" . }}
resources:
  requests: { cpu: 50m, memory: 128Mi }
  limits: { memory: 512Mi }
volumeMounts:
  - { name: backup, mountPath: /backup }
{{- end -}}
{{- end -}}

{{- define "calmeleon.dumpContainer" -}}
- name: dump
  {{- include "calmeleon.databaseTool" . | nindent 2 }}
  command:
    - sh
    - -ec
    - |
      {{- include "calmeleon.waitForDatabase" . | nindent 6 }}
      pg_dump --dbname="$DATABASE_URL" --format=custom --file=/backup/dump
      # Checks that the file can be read.
      pg_restore --list /backup/dump > /dev/null
{{- end -}}

{{/* Call with (list $ "folder/"). Each folder keeps its own number of copies. */}}
{{- define "calmeleon.uploadContainer" -}}
- name: upload
  {{- include "calmeleon.backupTool" . | nindent 2 }}
  command: [node, worker/dist/backup.js, upload, /backup/dump]
{{- end -}}

{{/* What every pod of calmeleon may reach. */}}
{{- define "calmeleon.egressToDnsAndDatabase" -}}
- ports:
    - { port: 53, protocol: UDP }
    - { port: 53, protocol: TCP }
{{- if .Values.postgresql.enabled }}
- to:
    - podSelector:
        matchLabels: {{- include "calmeleon.selector" (list . "postgresql") | nindent 10 }}
  ports:
    - { port: 5432 }
{{- else }}
- ports:
    - { port: {{ .Values.externalDatabase.port }} }
{{- end }}
{{- end }}

{{/* The storage of the backups, which can also be inside the cluster or its network. A policy cannot name a host. */}}
{{- define "calmeleon.egressToStorage" -}}
{{- $endpoint := urlParse .Values.backup.s3.endpoint -}}
- ports:
    - { port: {{ regexFind "[0-9]+$" (regexFind ":[0-9]+$" $endpoint.host) | default (ternary 80 443 (eq $endpoint.scheme "http")) }} }
{{- end }}
