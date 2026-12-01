/*
 * Build de prueba del Gantt: parchea → empaqueta → restaura.
 *   node build-test.js        GUID <real>_test, marca de compilación en la esquina
 * Con el guid real, Desktop serviría la versión de AppSource y no la tuya.
 */
const fs = require("fs");
const { execSync } = require("child_process");
const PBIVIZ = "pbiviz.json", SRC = "src/visual.ts";
const pb0 = fs.readFileSync(PBIVIZ, "utf8"), src0 = fs.readFileSync(SRC, "utf8");
try {
    const pb = JSON.parse(pb0);
    pb.visual.guid = pb.visual.guid + "_test";
    pb.visual.displayName = pb.visual.displayName + " (test)";
    fs.writeFileSync(PBIVIZ, JSON.stringify(pb, null, 2));
    const d = new Date(), p = n => String(n).padStart(2, "0");
    const stamp = `test ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    if (!src0.includes('const TEST_STAMP = ""; // TEST_STAMP_MARKER')) throw new Error("TEST_STAMP_MARKER no encontrado");
    fs.writeFileSync(SRC, src0.replace('const TEST_STAMP = ""; // TEST_STAMP_MARKER', `const TEST_STAMP = "${stamp}"; // TEST_STAMP_MARKER`));
    execSync("npx pbiviz package", { stdio: "inherit" });
    console.log("✅  Build de TEST completado (" + pb.visual.guid + ", " + stamp + ")");
} catch (e) {
    console.error("❌  Falló el build de test:", e.message);
    process.exitCode = 1;
} finally {
    fs.writeFileSync(PBIVIZ, pb0); fs.writeFileSync(SRC, src0);
    console.log("✅  Ficheros restaurados al estado de producción.");
}
