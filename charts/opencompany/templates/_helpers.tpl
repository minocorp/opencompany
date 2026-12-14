{{- define "opencompany.labels" -}}
app.kubernetes.io/name: opencompany
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Values.image.tag | default .Chart.AppVersion | quote }}
{{- end }}

{{- define "opencompany.selector" -}}
app.kubernetes.io/name: opencompany
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}
