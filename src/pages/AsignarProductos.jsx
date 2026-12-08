import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import useAuthStore from '../store/authStore'
import { api } from '../lib/apiClient'
import ProductGridTable from '../components/ProductGridTable'
import ColumnPickerModal from '../components/ColumnPickerModal'
import { getProductGridColumns } from '../lib/productGridColumns'

const PRODUCT_TABS = [
  { id: 'motos', label: 'Motos' },
  { id: 'motos_e', label: 'Motos-E' },
  { id: 'accesorios', label: 'Accesorios' },
  { id: 'repuestos', label: 'Repuestos' },
]

const GROUP_FIELD_BY_COLUMN = (currentTab) => {
  if (currentTab === 'motos' || currentTab === 'motos_e') {
    return {
      marca: 'marca',
      tipo: 'tipo',
      ano: 'ano',
      color: 'color',
      chasis: 'chasis',
      cilindrada: 'cilindrada',
      motor: 'motor',
      costo: 'costo',
      fecha_recepcion: 'fecha_recepcion',
      ...(currentTab === 'motos_e' ? { potencia: 'potencia', tipo_bateria: 'tipo_bateria', bateria: 'bateria' } : {}),
      punto_venta: 'punto_venta',
    }
  }
  return {
    marca: 'marca',
    producto: 'producto',
    tipo: 'tipo',
    color: 'color',
    talla: 'talla',
    precio: 'precio',
    fecha_recepcion: 'fecha_recepcion',
    punto_venta: 'punto_venta',
  }
}

const SIMPLE_GROUP_COLUMNS = {
  motos: ['marca', 'tipo', 'costo', 'cilindrada', 'punto_venta'],
  motos_e: ['marca', 'tipo', 'costo', 'cilindrada', 'potencia', 'tipo_bateria', 'bateria', 'punto_venta'],
  accesorios: ['marca', 'producto', 'tipo', 'talla', 'precio', 'punto_venta'],
  repuestos: ['marca', 'producto', 'tipo', 'precio', 'punto_venta'],
}

const FILTER_DEFAULT_EXCLUDED = {
  motos: ['chasis', 'motor'],
  motos_e: ['chasis', 'motor'],
  accesorios: [],
  repuestos: [],
}

const ASSIGNMENT_GRID_PREFS_KEY = 'assignment:grid:detail-columns:v2'

const loadGridPrefs = () => {
  if (typeof window === 'undefined') return {}
  try {
    return JSON.parse(window.localStorage.getItem(ASSIGNMENT_GRID_PREFS_KEY) || '{}')
  } catch {
    return {}
  }
}

const saveGridPrefs = (value) => {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(ASSIGNMENT_GRID_PREFS_KEY, JSON.stringify(value))
}

export default function AsignarProductos() {
  const { token, usuario, esSupervisor } = useAuthStore()
  const [puntos, setPuntos] = useState([])
  const [tab, setTab] = useState('motos')
  const [search, setSearch] = useState('')
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [detailedView, setDetailedView] = useState(false)
  const [columnPickerOpen, setColumnPickerOpen] = useState(false)
  const [detailColumnsByTab, setDetailColumnsByTab] = useState(() => loadGridPrefs())
  const [tickets, setTickets] = useState([])
  const [ticketsLoading, setTicketsLoading] = useState(false)

  const [form, setForm] = useState({
    origen_punto_venta_id: '',
    destino_punto_venta_id: '',
    items: [],
  })
  const [lastCode, setLastCode] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [review, setReview] = useState(null)
  const [reviewLoading, setReviewLoading] = useState(false)
  const [reviewSaving, setReviewSaving] = useState(false)
  const [reviewItems, setReviewItems] = useState([])
  const [reviewDestino, setReviewDestino] = useState('')
  const [reviewMotivo, setReviewMotivo] = useState('')
  const [reviewCatalogo, setReviewCatalogo] = useState([])
  const [reviewAddForm, setReviewAddForm] = useState({ tipo: 'motos', producto_id: '', cantidad: 1 })
  const isSup = esSupervisor()

  const S = {
    page: { fontFamily: 'Georgia,serif', color: 'var(--text)' },
    card: { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, padding: 18 },
    input: { width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-3)', color: 'var(--text)' },
    label: { fontSize: 11, color: 'var(--text-muted)', letterSpacing: 2, textTransform: 'uppercase', marginBottom: 6 },
    btn: { padding: '8px 14px', borderRadius: 6, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-dim)', cursor: 'pointer', fontSize: 12 },
    btnPrimary: { padding: '8px 14px', borderRadius: 6, border: '1px solid var(--accent)', background: 'var(--accent)', color: 'var(--accent-contrast)', cursor: 'pointer', fontSize: 12 },
  }

  useEffect(() => {
    if (!token) return
    api.listarPuntosVenta({ token }).then((res) => {
      if (!res.ok) return
      setPuntos(res.data)
      const central = res.data.find((p) => p.tipo === 'CENTRAL')
      const userPoint = res.data.find((p) => Number(p.id) === Number(usuario?.punto_venta_id))
      const firstPos = userPoint || res.data.find((p) => p.tipo !== 'CENTRAL' && p.activo)
      setForm((f) => ({
        ...f,
        origen_punto_venta_id: f.origen_punto_venta_id || (isSup ? (central ? String(central.id) : '') : (firstPos ? String(firstPos.id) : '')),
        destino_punto_venta_id: f.destino_punto_venta_id || (isSup ? (firstPos ? String(firstPos.id) : '') : (central ? String(central.id) : '')),
      }))
    })
  }, [token, usuario?.punto_venta_id, isSup])

  const originId = form.origen_punto_venta_id ? Number(form.origen_punto_venta_id) : null
  const destinationId = form.destino_punto_venta_id ? Number(form.destino_punto_venta_id) : null
  const originPoint = useMemo(() => puntos.find((p) => Number(p.id) === originId) || null, [puntos, originId])
  const destinationPoint = useMemo(() => puntos.find((p) => Number(p.id) === destinationId) || null, [puntos, destinationId])

  const inventoryScope = useMemo(() => {
    if (!originPoint) return null
    if (originPoint.tipo === 'CENTRAL') return { scope: 'central' }
    return { scope: 'point', puntoVentaId: originPoint.id }
  }, [originPoint])

  const loadTickets = async () => {
    if (!token) return
    setTicketsLoading(true)
    try {
      const res = await api.listarAsignacionesProductos({ token, limit: 80 })
      if (!res?.ok) return
      setTickets(res.data || [])
    } finally {
      setTicketsLoading(false)
    }
  }

  const fetchByTab = async (currentTab, params = {}) => {
    if (currentTab === 'motos') return api.listarMotos({ token, ...params })
    if (currentTab === 'motos_e') return api.listarMotosE({ token, ...params })
    if (currentTab === 'accesorios') return api.listarAccesorios({ token, ...params })
    if (currentTab === 'repuestos') return api.listarRepuestos({ token, ...params })
    return { ok: false, error: 'Tab no soportada' }
  }

  const load = async () => {
    if (!token) return
    if (!inventoryScope) return
    setLoading(true)
    try {
      const res = await fetchByTab(tab, {
        ...(search.trim() ? { buscar: search.trim() } : {}),
        ...(inventoryScope.scope === 'central' ? { scope: 'central' } : { scope: 'point', puntoVentaId: inventoryScope.puntoVentaId }),
      })
      if (!res.ok) return setResults([])
      setResults(res.data || [])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [token, tab, search, inventoryScope?.scope, inventoryScope?.puntoVentaId])
  useEffect(() => { loadTickets() }, [token])

  const formatTicketDate = (value) => {
    if (!value) return '-'
    const d = new Date(value)
    if (Number.isNaN(d.getTime())) return String(value)
    return d.toLocaleString('es-BO')
  }

  const formatBs = (n) => `Bs ${Number(n || 0).toLocaleString('es-BO', { maximumFractionDigits: 2 })}`
  const resultGridColumns = getProductGridColumns(tab, {
    formatBs,
    includeWarehouse: false,
    showCost: isSup,
    renderAction: (row) => (
      <button type="button" onClick={() => addItem(row)} style={S.btn} disabled={Number(row?.cantidad_libre || 0) <= 0}>
        Agregar
      </button>
    ),
  })
  const defaultDetailColumnIds = resultGridColumns.map((column) => column.id)
  const storedDetailColumnIds = detailColumnsByTab[tab]?.filter((id) => defaultDetailColumnIds.includes(id)) || []
  const activeDetailColumnIds = storedDetailColumnIds.length
    ? defaultDetailColumnIds.filter((id) => storedDetailColumnIds.includes(id) || id === 'acciones')
    : defaultDetailColumnIds

  const normalizeGroupValue = (value) => String(value ?? '').trim().toLocaleLowerCase('es')
  const buildGroupKey = (item, groupColumns) => groupColumns
    .map((columnId) => {
      if (columnId === 'punto_venta') {
        return normalizeGroupValue(item?.punto_venta_id ?? item?.punto_venta_nombre)
      }
      return normalizeGroupValue(item?.[GROUP_FIELD_BY_COLUMN(tab)[columnId]])
    })
    .join('||')

  const groupInventoryRows = (rows, groupColumns) => {
    const grouped = new Map()
    for (const row of rows) {
      const key = buildGroupKey(row, groupColumns)
      const existing = grouped.get(key)
      if (existing) {
        for (const columnId of Object.keys(GROUP_FIELD_BY_COLUMN(tab))) {
          if (groupColumns.includes(columnId)) continue
          const field = GROUP_FIELD_BY_COLUMN(tab)[columnId]
          if (field === 'punto_venta' || existing[field] === 'Varios') continue
          if (normalizeGroupValue(existing[field]) !== normalizeGroupValue(row?.[field])) {
            existing[field] = 'Varios'
          }
        }
        existing.cantidad_libre += Number(row?.cantidad_libre || 0)
        existing.cantidad_reservada += Number(row?.cantidad_reservada || 0)
        existing.cantidad_vendida += Number(row?.cantidad_vendida || 0)
        existing.sourceIds.push(row.id)
        continue
      }
      grouped.set(key, {
        ...row,
        groupKey: key,
        sourceIds: [row.id],
        cantidad_libre: Number(row?.cantidad_libre || 0),
        cantidad_reservada: Number(row?.cantidad_reservada || 0),
        cantidad_vendida: Number(row?.cantidad_vendida || 0),
      })
    }
    return [...grouped.values()]
  }

  const mainGroupColumns = activeDetailColumnIds.filter((columnId) => columnId !== 'acciones' && GROUP_FIELD_BY_COLUMN(tab)[columnId])
  const simpleGroupColumns = SIMPLE_GROUP_COLUMNS[tab] || []

  const groupedSimpleResults = groupInventoryRows(results || [], simpleGroupColumns)
  const groupedDetailedResults = groupInventoryRows(results || [], mainGroupColumns)
  const displayedResults = detailedView ? groupedDetailedResults : groupedSimpleResults

  const buildProductLabel = (product) => {
    const parts = [
      product?.marca,
      product?.producto,
      product?.tipo || product?.ano,
      product?.ano && product?.tipo ? product?.ano : null,
      product?.color,
      product?.potencia ?? product?.cilindrada,
      product?.tipo_bateria,
      product?.bateria,
    ].filter(Boolean)
    return parts.join(' · ') || `#${product?.id}`
  }

  const openPrint = (assignment) => {
    const items = assignment?.items || []
    const rowsHtml = items.map((it) => `
      <tr>
        <td>${it.producto_tipo ?? ''}</td>
        <td>${it.marca ?? ''}</td>
        <td>${it.producto ?? ''}</td>
        <td>${it.tipo ?? ''}</td>
        <td>${it.ano ?? ''}</td>
        <td>${it.color ?? ''}</td>
        <td>${it.potencia ?? it.cilindrada ?? ''}</td>
        <td>${it.tipo_bateria ?? ''}</td>
        <td>${it.bateria ?? ''}</td>
        <td style="text-align:right">${Number(it.cantidad ?? 0)}</td>
        <td style="text-align:right">${Number(it.precio_venta ?? 0).toFixed(2)}</td>
        <td style="text-align:right">${Number(it.subtotal ?? 0).toFixed(2)}</td>
      </tr>
    `).join('')

    const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${assignment.codigo}</title>
  <style>
    body { font-family: Georgia, serif; margin: 28px; color: #0f172a; }
    h1 { margin: 0 0 6px; font-size: 20px; }
    .meta { color: #475569; font-size: 12px; margin: 2px 0; }
    table { width: 100%; border-collapse: collapse; margin-top: 14px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px; font-size: 12px; text-align: left; }
    th { background: #f8fafc; }
    .totals { margin-top: 12px; font-size: 12px; color: #334155; }
    @media print { button { display: none; } body { margin: 0.8cm; } }
  </style>
</head>
<body>
  <button onclick="window.print()" style="margin-bottom:12px">Imprimir / Guardar como PDF</button>
  <h1>Ticket de consolidación</h1>
  <div class="meta"><b>Código:</b> ${assignment.codigo}</div>
  <div class="meta"><b>Estado:</b> ${assignment.estado}</div>
  <div class="meta"><b>Origen:</b> ${assignment.origen_nombre}</div>
  <div class="meta"><b>Destino:</b> ${assignment.destino_nombre}</div>
  <div class="meta"><b>Creado:</b> ${assignment.creado_en ? new Date(assignment.creado_en).toLocaleString('es-BO') : '-'}</div>
  <div class="meta"><b>Aplicado:</b> ${assignment.aplicado_en ? new Date(assignment.aplicado_en).toLocaleString('es-BO') : '-'}</div>

  <table>
    <thead>
      <tr>
        <th>Tipo</th><th>Marca</th><th>Producto</th><th>Codigo/Descripcion</th><th>Año</th><th>Color</th><th>Potencia (expresado en watts) / Cilindrada</th><th>Tipo de batería (Litio - Plomo ácido)</th><th>Batería (expresados en voltios amp/hora)</th>
        <th style="text-align:right">Cantidad</th>
        <th style="text-align:right">Precio venta</th>
        <th style="text-align:right">Subtotal</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="totals">
    <div><b>Total unidades:</b> ${Number(assignment.total_unidades ?? 0)}</div>
    <div><b>Total (precio venta):</b> ${Number(assignment.total_venta ?? 0).toFixed(2)}</div>
  </div>
</body>
</html>`

    const w = window.open('', '_blank')
    if (!w) return toast.error('Permite ventanas emergentes para imprimir')
    w.document.open()
    w.document.write(html)
    w.document.close()
    setTimeout(() => w.focus(), 50)
  }

  const addItem = (product) => {
    const key = `${tab}:${product.id}`
    const existing = form.items.find((it) => it.key === key)
    if (existing) {
      setForm((f) => ({
        ...f,
        items: f.items.map((it) => it.key === key ? { ...it, cantidad: String(Number(it.cantidad || 1) + 1) } : it),
      }))
      return
    }
    setForm((f) => ({
      ...f,
      items: [
        ...f.items,
        {
          key,
          kind: tab,
          product_id: product.id,
          nombre: buildProductLabel(product),
          disponible: Number(product.cantidad_libre || 0),
          cantidad: '1',
        },
      ],
    }))
  }

  const removeItem = (key) => setForm((f) => ({ ...f, items: f.items.filter((it) => it.key !== key) }))

  const updateQty = (key, value) => setForm((f) => ({
    ...f,
    items: f.items.map((it) => it.key === key ? { ...it, cantidad: value } : it),
  }))

  const submit = async () => {
    if (!originId || !destinationId) return toast.error('Selecciona origen y destino')
    if (originId === destinationId) return toast.error('Origen y destino no pueden ser iguales')
    if (!form.items.length) return toast.error('Agrega al menos un item')

    const payloadItems = form.items.map((it) => ({
      kind: it.kind,
      product_id: Number(it.product_id),
      cantidad: Number(it.cantidad),
    }))

    if (payloadItems.some((it) => !Number.isFinite(it.cantidad) || it.cantidad <= 0)) {
      return toast.error('Cantidad inválida en items')
    }

    const res = await api.crearAsignacionProductos({
      token,
      data: {
        origen_punto_venta_id: originId,
        destino_punto_venta_id: destinationId,
        items: payloadItems,
        autorizacion_password: isSup ? undefined : authPassword,
      },
    })
    if (!res?.ok) return toast.error(res?.error || 'No se pudo crear la asignación')
    setLastCode(res.data.codigo)
    toast.success(`Asignación creada: ${res.data.codigo}. En Inventario usa "Validar y aplicar" para mover el stock al punto de venta.`)
    setForm((f) => ({ ...f, items: [] }))
    if (!isSup) setAuthPassword('')
    loadTickets()
  }

  const buildReviewItemLabel = (it) => [
    it.marca,
    it.producto,
    it.tipo || it.ano,
    it.ano && it.tipo ? it.ano : null,
    it.color,
    it.potencia ?? it.cilindrada,
    it.tipo_bateria,
    it.bateria,
  ].filter(Boolean).join(' · ') || `#${it.producto_id}`

  const abrirRevision = async (ticket) => {
    setReviewLoading(true)
    try {
      const res = await api.obtenerAsignacionProductos({ token, codigo: ticket.codigo })
      if (!res?.ok) return toast.error(res?.error || 'No se pudo cargar la asignación')
      setReview(res.data)
      setReviewItems((res.data.items || []).map((it) => ({ ...it })))
      setReviewDestino(String(res.data.destino_punto_venta_id ?? ''))
      setReviewMotivo('')
      setReviewCatalogo([])
      setReviewAddForm({ tipo: 'motos', producto_id: '', cantidad: 1 })
    } finally {
      setReviewLoading(false)
    }
  }

  const cargarCatalogoRevision = async (tipo) => {
    if (!review?.origen_punto_venta_id) return
    const originPoint = puntos.find((p) => Number(p.id) === Number(review.origen_punto_venta_id))
    if (!originPoint) return
    const params = originPoint.tipo === 'CENTRAL'
      ? { scope: 'central' }
      : { scope: 'point', puntoVentaId: originPoint.id }
    const res = await fetchByTab(tipo, { soloStock: true, ...params })
    if (res?.ok) setReviewCatalogo(res.data || [])
  }

  const agregarItemRevision = () => {
    if (!reviewAddForm.producto_id) return toast.error('Selecciona un producto')
    const productId = Number(reviewAddForm.producto_id)
    const product = reviewCatalogo.find((p) => Number(p.id) === productId)
    if (!product) return
    const cantidad = Number(reviewAddForm.cantidad || 1)
    const existing = reviewItems.find((it) => it.producto_tipo === reviewAddForm.tipo && Number(it.producto_id) === productId)
    if (existing) {
      setReviewItems((prev) => prev.map((it) => it.id === existing.id ? { ...it, cantidad: Number(it.cantidad || 0) + cantidad } : it))
    } else {
      setReviewItems((prev) => [...prev, {
        id: `nuevo-${Date.now()}`,
        producto_tipo: reviewAddForm.tipo,
        producto_id: productId,
        cantidad,
        marca: product?.marca ?? null,
        producto: product?.producto ?? null,
        tipo: product?.tipo ?? null,
        ano: product?.ano ?? null,
        color: product?.color ?? null,
        cilindrada: product?.cilindrada ?? null,
        potencia: product?.potencia ?? null,
        tipo_bateria: product?.tipo_bateria ?? null,
        bateria: product?.bateria ?? null,
      }])
    }
    setReviewAddForm((f) => ({ ...f, producto_id: '', cantidad: 1 }))
  }

  const actualizarCantidadRevision = (id, cantidad) => {
    setReviewItems((prev) => prev.map((it) => it.id === id ? { ...it, cantidad: Number(cantidad || 0) } : it))
  }

  const quitarItemRevision = (id) => {
    setReviewItems((prev) => prev.filter((it) => it.id !== id))
  }

  const reviewPayloadItems = () => reviewItems.map((it) => ({
    kind: it.producto_tipo,
    product_id: Number(it.producto_id),
    cantidad: Number(it.cantidad),
  }))

  const validarRevision = () => {
    const payloadItems = reviewPayloadItems()
    if (!payloadItems.length) return { error: 'La asignación debe tener al menos un item' }
    if (payloadItems.some((it) => !Number.isFinite(it.cantidad) || it.cantidad <= 0)) return { error: 'Cantidad inválida en los items' }
    if (reviewDestino && Number(reviewDestino) === Number(review.origen_punto_venta_id)) {
      return { error: 'El destino no puede ser igual al origen' }
    }
    return { payloadItems }
  }

  const guardarCorrecciones = async () => {
    const valid = validarRevision()
    if (valid.error) return toast.error(valid.error)
    setReviewSaving(true)
    try {
      const res = await api.corregirAsignacion({
        token,
        codigo: review.codigo,
        data: {
          ...(reviewDestino ? { destino_punto_venta_id: Number(reviewDestino) } : {}),
          items: valid.payloadItems,
        },
      })
      if (!res?.ok) return toast.error(res?.error || 'No se pudieron guardar las correcciones')
      toast.success('Correcciones guardadas')
      loadTickets()
      setReview(null)
    } finally {
      setReviewSaving(false)
    }
  }

  const autorizarRevision = async () => {
    const valid = validarRevision()
    if (valid.error) return toast.error(valid.error)
    if (!window.confirm(`¿Autorizar la asignación ${review.codigo}? Se transferirá el stock según origen y destino.`)) return
    setReviewSaving(true)
    try {
      const fix = await api.corregirAsignacion({
        token,
        codigo: review.codigo,
        data: {
          ...(reviewDestino ? { destino_punto_venta_id: Number(reviewDestino) } : {}),
          items: valid.payloadItems,
        },
      })
      if (!fix?.ok) return toast.error(fix?.error || 'No se pudieron guardar las correcciones')
      const res = await api.autorizarAsignacion({ token, codigo: review.codigo })
      if (!res?.ok) return toast.error(res?.error || 'No se pudo autorizar la asignación')
      toast.success('Asignación autorizada y stock transferido')
      loadTickets()
      setReview(null)
    } finally {
      setReviewSaving(false)
    }
  }

  const rechazarRevision = async () => {
    if (!window.confirm(`¿Rechazar la asignación ${review.codigo}?`)) return
    setReviewSaving(true)
    try {
      const res = await api.rechazarAsignacion({ token, codigo: review.codigo, data: { motivo: reviewMotivo.trim() || undefined } })
      if (!res?.ok) return toast.error(res?.error || 'No se pudo rechazar la asignación')
      toast.success('Asignación rechazada')
      loadTickets()
      setReview(null)
    } finally {
      setReviewSaving(false)
    }
  }

  const originOptions = puntos.filter((p) => p.activo)
  const destinationOptions = puntos.filter((p) => p.activo)

  return (
    <div className="page-shell" style={S.page}>
      <ColumnPickerModal
        open={columnPickerOpen}
        title={`Columnas de ${PRODUCT_TABS.find((item) => item.id === tab)?.label || 'productos'}`}
        columns={resultGridColumns.filter((column) => column.id !== 'acciones')}
        selectedIds={activeDetailColumnIds.filter((id) => id !== 'acciones')}
        onToggle={(columnId) => {
          const currentIds = activeDetailColumnIds.filter((id) => id !== 'acciones')
          const nextSelected = currentIds.includes(columnId)
            ? currentIds.filter((id) => id !== columnId)
            : [...currentIds, columnId]
          if (!nextSelected.length) return
          const ordered = defaultDetailColumnIds.filter((id) => nextSelected.includes(id) || id === 'acciones')
          setDetailColumnsByTab((prev) => {
            const next = { ...prev, [tab]: ordered }
            saveGridPrefs(next)
            return next
          })
        }}
        onSelectAll={() => {
          setDetailColumnsByTab((prev) => {
            const next = { ...prev, [tab]: defaultDetailColumnIds }
            saveGridPrefs(next)
            return next
          })
        }}
        onClose={() => setColumnPickerOpen(false)}
      />
      <div className="page-header">
        <div style={{ fontSize: 10, letterSpacing: 4, color: 'var(--accent)', textTransform: 'uppercase', fontFamily: 'monospace' }}>ASIGNAR PRODUCTOS</div>
        <h1 style={{ margin: '4px 0 0', fontSize: 22, color: 'var(--text-strong)' }}>Consolidación</h1>
        <div style={{ marginTop: 6, fontSize: 12, color: 'var(--text-soft)' }}>
          Genera un código de asignación para mover inventario entre almacén y punto de venta.
        </div>
      </div>

      {lastCode && (
        <div style={{ marginBottom: 16, padding: 12, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-2)' }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 2, textTransform: 'uppercase', marginBottom: 6 }}>
            Código generado
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ fontFamily: 'monospace', fontSize: 16, color: 'var(--text-strong)' }}>{lastCode}</div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(lastCode)
                  toast.success('Copiado')
                } catch {
                  toast.error('No se pudo copiar')
                }
              }}
              style={S.btn}
            >
              Copiar
            </button>
          </div>
        </div>
      )}

      <div style={{ marginBottom: 16 }}>
        <div style={S.card}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 2 }}>Tickets de consolidación</div>
              <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>Listado de códigos generados (últimos {tickets?.length || 0}).</div>
            </div>
            <button type="button" onClick={loadTickets} style={S.btn} disabled={ticketsLoading}>
              {ticketsLoading ? 'Actualizando...' : 'Actualizar'}
            </button>
          </div>

          <div style={{ marginTop: 12 }} className="table-wrap list-scroll">
            <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ color: 'var(--text-faint)', textAlign: 'left' }}>
                  <th style={{ padding: '6px 4px' }}>Código</th>
                  <th style={{ padding: '6px 4px' }}>Origen</th>
                  <th style={{ padding: '6px 4px' }}>Destino</th>
                  <th style={{ padding: '6px 4px' }}>Items</th>
                  <th style={{ padding: '6px 4px' }}>Estado</th>
                  <th style={{ padding: '6px 4px' }}>Creado</th>
                  <th style={{ padding: '6px 4px' }}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {(tickets || []).map((t) => (
                  <tr key={t.id} style={{ borderTop: '1px solid var(--divider)' }}>
                    <td style={{ padding: '6px 4px', fontFamily: 'monospace', color: 'var(--text-strong)' }}>{t.codigo}</td>
                    <td style={{ padding: '6px 4px' }}>{t.origen_nombre}</td>
                    <td style={{ padding: '6px 4px' }}>{t.destino_nombre}</td>
                    <td style={{ padding: '6px 4px' }}>{t.total_items ?? 0}</td>
                    <td style={{ padding: '6px 4px' }}>{t.estado}</td>
                    <td style={{ padding: '6px 4px', color: 'var(--text-muted)' }}>{formatTicketDate(t.creado_en)}</td>
                    <td style={{ padding: '6px 4px', minWidth: 220 }}>
                      <div className="button-row" style={{ gap: 6 }}>
                        {isSup && t.estado === 'PENDIENTE' && (
                          <button
                            type="button"
                            style={{ ...S.btn, borderColor: 'var(--accent)', color: 'var(--accent)' }}
                            onClick={() => abrirRevision(t)}
                          >
                            Revisar
                          </button>
                        )}
                        <button
                          type="button"
                          style={S.btn}
                          onClick={async () => {
                            const res = await api.obtenerAsignacionProductos({ token, codigo: t.codigo })
                            if (!res?.ok) return toast.error(res?.error || 'No se pudo imprimir el ticket')
                            openPrint(res.data)
                          }}
                        >
                          Imprimir
                        </button>
                        <button
                          type="button"
                          style={S.btn}
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(t.codigo)
                              toast.success('Copiado')
                            } catch {
                              toast.error('No se pudo copiar')
                            }
                          }}
                        >
                          Copiar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {(tickets || []).length === 0 && !ticketsLoading && (
                  <tr>
                    <td colSpan={7} style={{ padding: '10px 4px', color: 'var(--text-muted)' }}>
                      Sin tickets aún.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="grid-main-two">
        <div className="stack-md">
          <div style={S.card}>
            <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 10 }}>Origen y destino</div>
            <div className="grid-two-tight">
              <div>
                <div style={S.label}>Origen</div>
                <select
                  style={S.input}
                  value={form.origen_punto_venta_id}
                  onChange={(e) => setForm((f) => ({ ...f, origen_punto_venta_id: e.target.value }))}
                >
                  <option value="">Selecciona origen</option>
                  {originOptions.map((p) => (
                    <option key={p.id} value={p.id}>{p.tipo === 'CENTRAL' ? 'Almacen Central' : p.nombre}</option>
                  ))}
                </select>
              </div>
              <div>
                <div style={S.label}>Destino</div>
                <select
                  style={S.input}
                  value={form.destino_punto_venta_id}
                  onChange={(e) => setForm((f) => ({ ...f, destino_punto_venta_id: e.target.value }))}
                >
                  <option value="">Selecciona destino</option>
                  {destinationOptions.map((p) => (
                    <option key={p.id} value={p.id}>{p.tipo === 'CENTRAL' ? 'Almacen Central' : p.nombre}</option>
                  ))}
                </select>
              </div>
            </div>
            {originPoint && destinationPoint && (
              <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-soft)' }}>
                {originPoint.tipo === 'CENTRAL' ? '🏬 Almacén Central' : `🏪 ${originPoint.nombre}`} →{' '}
                {destinationPoint.tipo === 'CENTRAL' ? '🏬 Almacén Central' : `🏪 ${destinationPoint.nombre}`}
              </div>
            )}
            {!isSup && (
              <div style={{ marginTop: 12 }}>
                <div style={S.label}>Contraseña para autorizar</div>
                <input
                  style={S.input}
                  type="password"
                  placeholder="Ingresa tu contraseña"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                />
                <div style={{ marginTop: 6, fontSize: 12, color: 'var(--text-soft)' }}>
                  Debes confirmar tu contraseña para habilitar la asignación entre almacén central y tu tienda.
                </div>
              </div>
            )}
          </div>

          <div style={S.card}>
            <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 10 }}>Items</div>
            {form.items.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                Aún no agregaste items. Busca productos a la derecha y presiona “Agregar”.
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 10 }}>
                {form.items.map((it) => (
                  <div key={it.key} style={{ borderTop: '1px solid var(--divider)', paddingTop: 10 }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                      <div style={{ minWidth: 220 }}>
                        <div style={{ color: 'var(--text-strong)' }}>{it.nombre}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          Tipo: {it.kind} · Disponible (origen): {it.disponible}
                        </div>
                      </div>
                      <div className="button-row" style={{ gap: 8 }}>
                        <input
                          style={{ ...S.input, width: 120 }}
                          type="number"
                          min="1"
                          max={it.disponible || undefined}
                          value={it.cantidad}
                          onChange={(e) => updateQty(it.key, e.target.value)}
                        />
                        <button type="button" onClick={() => removeItem(it.key)} style={S.btn}>Quitar</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="button-row" style={{ marginTop: 12 }}>
              <button type="button" onClick={submit} style={S.btnPrimary} disabled={!isSup && !authPassword.trim()}>
                Generar código
              </button>
            </div>
          </div>
        </div>

        <div style={S.card}>
          <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 10 }}>Buscar productos (en origen)</div>
          <div className="button-row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
            {PRODUCT_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                style={{
                  ...S.btn,
                  background: tab === t.id ? 'var(--accent)' : 'transparent',
                  color: tab === t.id ? 'var(--accent-contrast)' : 'var(--text-dim)',
                  borderColor: tab === t.id ? 'var(--accent)' : 'var(--border)',
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div style={{ marginBottom: 12 }}>
            <input
              style={S.input}
              placeholder="Buscar producto"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="button-row" style={{ marginBottom: 12 }}>
            <button type="button" onClick={() => setDetailedView((value) => !value)} style={S.btn}>
              {detailedView ? 'Vista simple' : 'Vista detallada'}
            </button>
            {detailedView && (
              <button type="button" onClick={() => setColumnPickerOpen(true)} style={S.btn}>
                Personalizar columnas
              </button>
            )}
          </div>
          {!originPoint ? (
            <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>Selecciona un origen para buscar stock.</div>
          ) : loading ? (
            <div style={{ color: 'var(--text-muted)' }}>Cargando...</div>
          ) : detailedView ? (
            <ProductGridTable
              columns={resultGridColumns}
              visibleColumnIds={activeDetailColumnIds}
              rows={displayedResults}
              emptyText="Sin resultados."
            />
          ) : (
            <div className="list-scroll" style={{ maxHeight: 520 }}>
              {displayedResults.map((p) => (
                <div key={p.groupKey || p.id} style={{ borderTop: '1px solid var(--divider)', padding: '10px 0', fontSize: 12 }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ minWidth: 220 }}>
                      <div style={{ color: 'var(--text-strong)' }}>
                        {buildProductLabel(p)}
                      </div>
                      <div style={{ color: 'var(--text-soft)' }}>
                        Stock: {Number(p.cantidad_libre || 0)}
                        {p.ano ? ` · Año: ${p.ano}` : ''}
                        {p.color ? ` · Color: ${p.color}` : ''}
                      </div>
                    </div>
                    <button type="button" onClick={() => addItem(p)} style={S.btn} disabled={Number(p.cantidad_libre || 0) <= 0}>
                      Agregar
                    </button>
                  </div>
                </div>
              ))}
              {displayedResults.length === 0 && (
                <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>Sin resultados.</div>
              )}
            </div>
          )}
        </div>
      </div>

      {review && (
        <div
          onClick={() => { if (!reviewSaving) setReview(null) }}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 1000,
          }}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{
              width: 'min(760px, 100%)',
              maxHeight: '86vh',
              overflow: 'auto',
              background: 'var(--card)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: 18,
              color: 'var(--text)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 16, color: 'var(--text-strong)' }}>Revisar asignación</div>
                <div style={{ fontSize: 12, color: 'var(--text-soft)', marginTop: 4 }}>
                  {review.codigo} · {review.estado} · Creada {review.creado_en ? new Date(review.creado_en).toLocaleString('es-BO') : '-'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReview(null)}
                disabled={reviewSaving}
                style={{ border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-dim)', borderRadius: 6, padding: '8px 10px', cursor: 'pointer', fontSize: 12 }}
              >
                Cerrar
              </button>
            </div>

            {reviewLoading ? (
              <div style={{ color: 'var(--text-muted)' }}>Cargando...</div>
            ) : (
              <>
                <div className="grid-two-tight" style={{ marginBottom: 12 }}>
                  <div>
                    <div style={S.label}>Origen</div>
                    <div style={{ fontSize: 13, color: 'var(--text-strong)' }}>{review.origen_nombre}</div>
                  </div>
                  <div>
                    <div style={S.label}>Destino</div>
                    <select style={S.input} value={reviewDestino} onChange={(e) => setReviewDestino(e.target.value)} disabled={reviewSaving}>
                      <option value="">Selecciona destino</option>
                      {puntos.filter((p) => p.activo).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.tipo === 'CENTRAL' ? 'Almacen Central' : p.nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={S.label}>Items ({reviewItems.length})</div>
                  {reviewItems.length > 0 && (
                    <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                      Unidades: {reviewItems.reduce((sum, it) => sum + Number(it.cantidad || 0), 0)}
                    </div>
                  )}
                </div>

                <div className="table-wrap" style={{ marginBottom: 12 }}>
                  <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ color: 'var(--text-faint)', textAlign: 'left' }}>
                        <th style={{ padding: '6px 4px' }}>Producto</th>
                        <th style={{ padding: '6px 4px', width: 110 }}>Cantidad</th>
                        <th style={{ padding: '6px 4px', width: 80 }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {reviewItems.map((it) => (
                        <tr key={it.id} style={{ borderTop: '1px solid var(--divider)' }}>
                          <td style={{ padding: '6px 4px' }}>
                            <div style={{ color: 'var(--text-strong)' }}>{buildReviewItemLabel(it)}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{it.producto_tipo}</div>
                          </td>
                          <td style={{ padding: '6px 4px' }}>
                            <input
                              style={S.input}
                              type="number"
                              min="1"
                              value={it.cantidad}
                              disabled={reviewSaving}
                              onChange={(e) => actualizarCantidadRevision(it.id, e.target.value)}
                            />
                          </td>
                          <td style={{ padding: '6px 4px' }}>
                            <button type="button" style={S.btn} disabled={reviewSaving} onClick={() => quitarItemRevision(it.id)}>
                              Quitar
                            </button>
                          </td>
                        </tr>
                      ))}
                      {reviewItems.length === 0 && (
                        <tr>
                          <td colSpan={3} style={{ padding: '10px 4px', color: 'var(--text-muted)' }}>
                            Sin items. Agrega productos con stock en el origen.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div style={{ padding: 10, border: '1px solid var(--border)', borderRadius: 8, marginBottom: 12 }}>
                  <div style={S.label}>Agregar producto (del origen)</div>
                  <div className="grid-three" style={{ gap: 8, alignItems: 'end' }}>
                    <div>
                      <div style={S.label}>Tipo</div>
                      <select
                        style={S.input}
                        value={reviewAddForm.tipo}
                        disabled={reviewSaving}
                        onChange={(e) => {
                          setReviewAddForm({ tipo: e.target.value, producto_id: '', cantidad: 1 })
                          setReviewCatalogo([])
                          cargarCatalogoRevision(e.target.value)
                        }}
                      >
                        {PRODUCT_TABS.map((t) => (
                          <option key={t.id} value={t.id}>{t.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <div style={S.label}>Producto</div>
                      <select
                        style={S.input}
                        value={reviewAddForm.producto_id}
                        disabled={reviewSaving}
                        onChange={(e) => setReviewAddForm((f) => ({ ...f, producto_id: e.target.value }))}
                      >
                        <option value="">{reviewCatalogo.length ? 'Selecciona producto' : 'Cargando...'}</option>
                        {reviewCatalogo.map((p) => (
                          <option key={p.id} value={p.id}>
                            {buildProductLabel(p)} · Stock {Number(p.cantidad_libre || 0)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <div style={S.label}>Cantidad</div>
                      <input
                        style={S.input}
                        type="number"
                        min="1"
                        value={reviewAddForm.cantidad}
                        disabled={reviewSaving}
                        onChange={(e) => setReviewAddForm((f) => ({ ...f, cantidad: e.target.value }))}
                      />
                    </div>
                    <div>
                      <button type="button" style={{ ...S.btn, width: '100%' }} disabled={reviewSaving} onClick={agregarItemRevision}>
                        Agregar
                      </button>
                    </div>
                  </div>
                </div>

                <div style={{ marginBottom: 12 }}>
                  <div style={S.label}>Motivo de rechazo (opcional)</div>
                  <textarea
                    style={{ ...S.input, minHeight: 60 }}
                    value={reviewMotivo}
                    disabled={reviewSaving}
                    onChange={(e) => setReviewMotivo(e.target.value)}
                    placeholder="Ej: stock insuficiente en el origen, corregir destino..."
                  />
                </div>

                <div className="button-row" style={{ justifyContent: 'flex-end' }}>
                  <button type="button" style={S.btn} disabled={reviewSaving} onClick={guardarCorrecciones}>
                    Guardar correcciones
                  </button>
                  <button
                    type="button"
                    style={{ ...S.btn, borderColor: 'var(--danger)', color: 'var(--danger)' }}
                    disabled={reviewSaving}
                    onClick={rechazarRevision}
                  >
                    Rechazar
                  </button>
                  <button
                    type="button"
                    style={{ ...S.btnPrimary, opacity: reviewSaving ? 0.7 : 1 }}
                    disabled={reviewSaving}
                    onClick={autorizarRevision}
                  >
                    {reviewSaving ? 'Procesando...' : 'Autorizar y transferir'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
