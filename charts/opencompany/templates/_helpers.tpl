{{- define "opencompany.tag" -}}
{{ .Values.image.tag | default .Chart.AppVersion }}
{{- end }}

{{- define "opencompany.labels" -}}
app.kubernetes.io/name: opencompany
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ include "opencompany.tag" . | quote }}
{{- end }}

{{- define "opencompany.selector" -}}
app.kubernetes.io/name: opencompany
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}
