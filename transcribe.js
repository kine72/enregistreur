const $ = id => document.getElementById(id);
let markdownOutput = "";
$("transcribe").addEventListener("click", async () => {
  $("error").textContent = "";
  $("progress").textContent = "";
  $("result-panel").hidden = true;
  const file = $("audio").files[0];
  const apiKey = $("api-key").value.trim();
  if (!file) { $("error").textContent = "Sélectionne d’abord un fichier MP3."; return; }
  if (!apiKey) { $("error").textContent = "Ajoute ta clé API OpenAI."; return; }
  if (file.size > 25 * 1024 * 1024) {
    $("error").textContent = "Ce fichier dépasse 25 Mo. L’API de transcription accepte actuellement des fichiers jusqu’à 25 Mo. Il faudra le découper avant transcription.";
    return;
  }
  $("transcribe").disabled = true;
  $("progress").textContent = "Envoi du fichier et transcription en cours…";
  try {
    const form = new FormData();
    form.append("file", file, file.name);
    form.append("model", "gpt-transcribe");
    form.append("language", "fr");
    form.append("response_format", "json");
    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey },
      body: form
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error?.message || "Erreur API (" + response.status + "). Vérifie la clé et les droits API.");
    const transcript = (data.text || "").trim();
    if (!transcript) throw new Error("La transcription est vide.");
    const title = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
    markdownOutput = [
      "# " + title,
      "",
      "> Transcription automatique réalisée avec OpenAI. À relire : des erreurs de reconnaissance peuvent subsister.",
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
    $("progress").textContent = "Transcription terminée. Tu peux relire le texte puis télécharger le Markdown.";
  } catch (error) {
    $("error").textContent = error.message || String(error);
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
  a.download = ($("audio").files[0]?.name || "transcription").replace(/\.[^.]+$/, "") + ".md";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
