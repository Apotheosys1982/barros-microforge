import type { ElectrobunConfig } from "electrobun";

export default {
  app: {
    name: "MicroForge",
    identifier: process.env.MICROFORGE_PREVIEW === "1" ? "local.microforge.phaseib" : "local.microforge.operator",
    version: "0.2.0-rc.1",
    description: "Local desktop operator shell for MicroForge."
  },
  build: {
    bun: {
      entrypoint: "src/index.ts"
    },
    views: {
      main: {
        entrypoint: "app/main.js"
      }
    },
    copy: {
      "app/index.html": "views/main/index.html",
      "app/styles.css": "views/main/styles.css",
      "app/vendor/xterm.css": "views/main/vendor/xterm.css",
      "app/vendor/xterm.mjs": "views/main/vendor/xterm.mjs",
      "app/vendor/addon-fit.mjs": "views/main/vendor/addon-fit.mjs"
    },
    buildFolder: "build",
    artifactFolder: "artifacts",
    targets: "current",
    mac: {
      bundleCEF: false,
      createDmg: false,
      codesign: false
    },
    linux: {
      bundleCEF: false
    },
    win: {
      bundleCEF: false
    }
  }
} satisfies ElectrobunConfig;
