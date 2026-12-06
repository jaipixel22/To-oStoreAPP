# To-oStoreAPP

App de tienda construida con **Expo (React Native) + TypeScript**.

## Requisitos

- Node.js 20 o superior
- npm
- La app **Expo Go** en tu teléfono (Android/iOS) o un emulador

## Instalación

```bash
npm install
```

## Ejecutar

```bash
npm start        # servidor de desarrollo (escanea el QR con Expo Go)
npm run android  # emulador/dispositivo Android
npm run ios      # simulador iOS (requiere macOS)
npm run web      # versión web
```

## Verificar

```bash
npx tsc --noEmit   # typecheck
npx expo-doctor    # diagnóstico de dependencias y configuración
```

## Estructura

```
App.tsx                     # pantalla principal (catálogo + búsqueda + carrito)
src/
  components/ProductCard.tsx  # tarjeta de producto
  data/products.ts            # datos de ejemplo y tipos
assets/                     # íconos e imágenes
app.json                    # configuración de Expo
```

## Notas

- El catálogo usa datos de ejemplo en `src/data/products.ts`; cámbialos o conéctalos a una API.
- El contador del carrito es local (`useState`); aún no hay persistencia ni checkout.
