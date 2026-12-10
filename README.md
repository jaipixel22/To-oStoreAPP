# ToñoStore

Libreta digital para una tienda deportiva de **Cúcuta, Colombia**, **100 %
offline**: anota ventas y gastos del día, calcula el cuadre semanal y controla
los fiados/pendientes. Sin backend, sin internet y sin inicio de sesión.

Todos los montos se manejan en **pesos colombianos (COP)**, en pesos enteros y
con formato `es-CO` (punto de miles, sin centavos): `$ 45.000`, `$ 1.250.000`.

Hecha con **Expo SDK 58 + React Native + TypeScript + expo-sqlite**.

## Funciones

- **Libreta diaria**: cobrado de hoy, balance del día y lista de movimientos.
  Formulario rápido de venta/gasto con monto en COP, concepto, método de pago
  (**Efectivo, Nequi, Daviplata, Transferencia, Datáfono**) y estado
  Pagado/Pendiente.
- **Cuadre semanal**: semana actual (lunes a domingo) o rango de fechas
  personalizado. Ventas cobradas, pendientes, gastos, resultado neto y desglose
  exacto por método de pago. Botón nativo para compartir el resumen por
  WhatsApp u otra app.
- **Pendientes**: fiados y apartados con saldo, barra de abonos,
  **Registrar abono** y **Marcar como pagado**.
- **Inventario**: productos con costo, precio, stock y alerta de bajo stock.
  Al vender eliges uno o varios productos y las unidades se descuentan solas;
  si editas o eliminas la venta, el stock se ajusta. Muestra lo que queda y lo
  que se ha vendido de cada producto. _(Disponible en la versión web/PWA.)_
- **Respaldo local**: exporta e importa un archivo `.json` desde el Cuadre.

## Versión web (PWA)

La app también está publicada como PWA instalable para iPhone/Android:

**https://jaipixel22.github.io/To-oStoreAPP/**

- Vive en `web/` (Vite + React) y comparte la lógica de negocio de `src/core`.
- Guarda los datos en el propio dispositivo (IndexedDB); no hay backend.
- Se actualiza sola al hacer `push` a `main` con el workflow
  `.github/workflows/deploy-web.yml`; la URL nunca cambia.
- En iPhone: abrir en **Safari** → **Compartir** → **“Agregar a inicio”**.

## Requisitos

- Node.js 20 o superior y npm.
- En el teléfono: **Expo Go** compatible con SDK 58, o un development build.
- Teléfono y computadora en la misma red Wi‑Fi (o usar `--tunnel`).

## Instalación y ejecución

```bash
npm install
npx expo start
```

Escanea el código QR con Expo Go (Android) o con la Cámara (iOS).

Si la red bloquea la conexión local:

```bash
npx expo start --tunnel
```

Otras variantes:

```bash
npm run android   # abre el emulador/dispositivo Android
npm run ios       # simulador iOS (requiere macOS)
```

> La app nativa está pensada para Android/iOS. La app web no usa `expo-sqlite`:
> vive en `web/` y guarda los datos con IndexedDB, por eso funciona como PWA sin
> WebAssembly.

## Verificación

```bash
npm test           # 17 pruebas del núcleo de cálculos
npm run typecheck  # tsc --noEmit
npm run lint       # expo lint
npx expo-doctor    # diagnóstico de dependencias y configuración
```

## Moneda y métodos de pago

- **Moneda**: pesos colombianos (COP), sin centavos. Se escribe `50000` o
  `50.000` y se guarda/muestra `$ 50.000`; no se divide por 100.
- **Métodos nuevos**: Efectivo, Nequi, Daviplata, Transferencia
  (Bancolombia, llaves u otros) y Datáfono (débito/crédito).
- **Compatibilidad**: los registros y respaldos antiguos con `Pago Móvil` se
  conservan y se muestran como «Pago Móvil (antiguo)»; no se borran ni se
  reinterpretan sus montos.

## Cómo se calculan los números

- **Venta pagada al anotarla**: cuenta completa el día en que se anotó.
- **Venta pendiente**: cada abono cuenta en el día en que se cobra; mientras no
  tenga abonos, no suma a lo cobrado.
- **Gasto**: resta del balance el día en que se anotó (siempre queda pagado).
- **Cuadre semanal**: suma las entradas de dinero del rango y le resta los
  gastos. Los abonos de ventas viejas cobrados en la semana sí cuentan.
- **Pendiente del rango**: saldo que falta por cobrar de las ventas anotadas
  dentro del rango.
- **Desglose por método**: solo entradas de dinero (ventas y abonos), sin restar
  gastos.
- La semana empieza en **lunes** y las fechas se manejan en hora local
  (`YYYY-MM-DD`), sin desfase UTC.

## Respaldo

En la pestaña **Cuadre**:

- **Exportar**: crea `tonostore-respaldo-AAAA-MM-DD-HHmm.json` y abre el menú del
  teléfono para guardarlo en Archivos, Drive o enviarlo por WhatsApp. Incluye
  movimientos, abonos e inventario.
- **Importar**: busca un `.json`, valida el formato y **reemplaza** los datos
  locales. La app pide confirmación antes de borrar lo actual. Los respaldos
  viejos (sin inventario) se pueden importar y conservan el inventario actual.

Guarda una copia fuera del teléfono de vez en cuando: si se desinstala la app,
los datos locales se pierden.

## Estructura

```
src/
  app/                      # rutas de Expo Router
    _layout.tsx             # SQLiteProvider + LedgerProvider
    (tabs)/_layout.tsx      # barra inferior: Libreta, Cuadre, Pendientes
    (tabs)/index.tsx        # Libreta del día
    (tabs)/cuadre.tsx       # Cuadre semanal / rango + respaldos
    (tabs)/pendientes.tsx   # Fiados y abonos
  core/                     # lógica pura, sin React Native (probada con node:test)
    types.ts  dates.ts  money.ts  inventory.ts  summaries.ts  summaryText.ts  constants.ts
  db/
    schema.ts               # migración SQLite v1 → v2 (COP + métodos de pago)
    repository.ts           # CRUD de movimientos y abonos
  services/backup.ts        # exportar/importar .json
  data/LedgerProvider.tsx   # estado global y refresco desde SQLite
  components/               # modales y componentes de UI
  theme.ts                  # colores, espaciados y sombras
web/                        # PWA (Vite + React + IndexedDB)
  src/App.tsx               # Libreta, Inventario, Cuadre y Pendientes
  src/db/database.ts        # IndexedDB v2: movimientos, abonos e inventario
  src/lib/backup.ts         # respaldo .json con inventario
tests/core.test.mjs         # pruebas de la lógica de negocio
```
