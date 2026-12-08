const $ = id => document.getElementById(id);
let markdownOutput = "";

$("transcribe").addEventListener("click", async () => {
  $("error").textContent = "";
  $("progress").textContent = "";
  $("result-panel").hidden = true;
  const file = $("audio").files[0];
  if (!file) { $("error").textContent = "Sélectionne d’abord un fichier audio."; return; }

  $("transcribe").disabled = true;
  $("progress").textContent = "Vérification du moteur local…";
  try {
    const health = await fetch("http://127.0.0.1:8765/health");
    if (!health.ok) throw new Error("Le moteur local ne répond pas.");
    $("progress").textContent = "Transcription sur ce PC en cours. Cela peut prendre plusieurs minutes…";

    const form = new FormData();
    form.append("file", file, file.name);
    const response = await fetch("http://127.0.0.1:8765/transcribe", {
      method: "POST",
      body: form
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || "Erreur du moteur local (" + response.status + ").");
    const transcript = (data.text || "").trim();
    if (!transcript) throw new Error("La transcription est vide.");

    const title = file.name.replace(/\\.[^.]+$/, "").replace(/[_-]+/g, " ");
    markdownOutput = [
      "# " + title,
      "",
      "> Transcription automatique réalisée localement sur ce PC. À relire : des erreurs de reconnaissance peuvent subsister.",
      "",
      "## Consignes pour l’IA",
      "",
      "À partir de la transcription ci-dessous, produis une fiche de cours structurée : organise les idées par thèmes, ajoute des titres et sous-titres pertinents, extrais les notions clés, les étapes, les exemples et les points à retenir. Ne complète pas avec des informations inventées. Signale les passages ambigus.",
      "",
      "## Transcription intégrale",
      "",
      transcript,
      ""
    ].join("\n");
    $("markdown").value = markdownOutput;
    $("result-panel").hidden = false;
    $("progress").textContent = "Transcription terminée sur ce PC. Tu peux relire le texte puis télécharger le Markdown.";
  } catch (error) {
    if (error instanceof TypeError) {
      $("error").textContent = "Impossible de joindre le moteur local. Lance d’abord demarrer-transcription.bat dans le dossier de l’application, puis réessaie.";
    } else {
      $("error").textContent = error.message || String(error);
    }
    $("progress").textContent = "";
  } finally {
    $("transcribe").disabled = false;
  }
});

$("download").addEventListener("click", () => {
  const blob = new Blob([markdownOutput], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = ($("audio").files[0]?.name || "transcription").replace(/\\.[^.]+$/, "") + ".md";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
