# Calculadora Científica

Calculadora científica web con soporte de fracciones exactas, funciones científicas y un graficador interactivo. Incluye tema claro y oscuro.

## Características

- Operaciones aritméticas, trigonométricas, logarítmicas, potencias, raíces y factoriales.
- Modo `a/b`: muestra resultados exactos como fracción cuando es posible (usando aritmética racional con `BigInt`), además del valor decimal.
- Modo grados/radianes.
- Historial de operaciones (persistente en el navegador).
- Graficador de funciones `y = f(x)`: múltiples funciones simultáneas, arrastrar para mover, zoom con la rueda del ratón o pellizco táctil.
- Tema claro/oscuro con detección de preferencia del sistema y persistencia.

## Estructura del proyecto

```
.
├── calculadora-cientifica/   # Frontend estático (HTML/CSS/JS puro, sin dependencias)
│   ├── index.html
│   ├── styles.css
│   └── script.js
├── server.js                 # Servidor estático mínimo (Node, sin dependencias externas)
├── package.json
└── README.md
```

## Uso local

Abre `calculadora-cientifica/index.html` directamente en el navegador, o levanta el servidor incluido:

```bash
npm start
```

Esto sirve la aplicación en `http://localhost:3000` (o el puerto definido en la variable de entorno `PORT`).

## Despliegue en Railway

Este proyecto está listo para desplegarse en [Railway](https://railway.app) sin configuración adicional:

1. En Railway, crea un nuevo proyecto y selecciona **Deploy from GitHub repo**, eligiendo este repositorio.
2. Railway detecta automáticamente `package.json` (Nixpacks) y ejecuta `npm install` seguido de `npm start`.
3. El servidor (`server.js`) escucha en `process.env.PORT`, la variable que Railway inyecta automáticamente — no requiere configuración manual.
4. Una vez desplegado, Railway asigna un dominio público donde la calculadora queda accesible.

No se requieren variables de entorno ni bases de datos: es una aplicación totalmente estática servida por un pequeño servidor Node.
