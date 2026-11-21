// Shown in the UI for the pipeline's step and status names
export const STEP_LABEL: Record<string, string> = {
  ingest: 'Ambil media',
  analyze: 'Analisis scene',
  tag: 'Deskripsi AI',
  script: 'Naskah',
  voice: 'Suara',
  edit: 'Susun klip',
  preview: 'Pratinjau',
  render: 'Render',
}
export const STATUS_LABEL: Record<string, string> = {
  pending: 'belum',
  reserved: 'disiapkan',
  queued: 'antre',
  running: 'berjalan',
  done: 'selesai',
  failed: 'gagal',
  cancelled: 'dibatalkan',
}

// Steps with a quality gate (pipeline/qc GATES)
export const QC_STEPS = ['script', 'voice', 'edit', 'render']

// daisyUI badge color per status, shared by steps, jobs and posts
export const STATUS_TONE: Record<string, string> = {
  reserved: 'badge-info',
  queued: 'badge-info',
  running: 'badge-primary',
  uploading: 'badge-primary',
  producing: 'badge-primary',
  done: 'badge-success',
  ready: 'badge-success',
  failed: 'badge-error',
}
