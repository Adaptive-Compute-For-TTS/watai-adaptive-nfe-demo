"use strict";

const POLICY = {
  fixed_32: {subtitle: "High-compute reference", icon: "32"},
  adaptive: {subtitle: "Learned choice before every patch", icon: "ML"},
  native_default_10: {subtitle: "Pinned SOAR runtime defaults", icon: "10"},
  fixed_4: {subtitle: "Explicit budget, same checkpoint", icon: "4"},
};
const state = {data: null, current: null, patch: 0};
const $ = (id) => document.getElementById(id);
const escaped = (value) => String(value).replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const number = (value) => value.toLocaleString("en-US");
const formatted = (value, digits = 2) => value == null ? "Unavailable" : Number(value).toFixed(digits);
const adaptive = () => state.current.policies.find((p) => p.id === "adaptive");

function stopAll() {
  document.querySelectorAll("audio").forEach((audio) => audio.pause());
}

function audioCard(policy) {
  const meta = POLICY[policy.id];
  const budgets = [...new Set(policy.schedule)];
  const pattern = budgets.length === 1
    ? `NFE ${budgets[0]} for all ${policy.patches} patches`
    : `NFE ${budgets.join(" / ")} · ${policy.switches} within-utterance changes`;
  const wer = policy.wer == null ? "Unavailable" : `${(policy.wer * 100).toFixed(2)}%`;
  return `<article class="audio-card" data-mode="${policy.id}">
    <div class="policy-heading"><div><h4>${escaped(policy.label)}</h4><p class="policy-subtitle">${meta.subtitle}</p></div><span class="policy-icon" aria-hidden="true">${meta.icon}</span></div>
    <audio controls preload="metadata" src="${escaped(policy.audio)}" aria-label="${escaped(policy.label)}: ${escaped(state.current.text)}"></audio>
    <div class="policy-stats"><div class="policy-stat"><strong>${number(policy.evaluations)}</strong><span>evaluations</span></div><div class="policy-stat"><strong>${policy.patches}</strong><span>audio patches</span></div><div class="policy-stat"><strong>${formatted(policy.duration)} s</strong><span>audio duration</span></div></div>
    <div class="audio-diagnostics"><span title="Automatic speech recognition word error rate; not a perceptual quality verdict.">ASR WER <strong>${wer}</strong></span><span title="NISQA-TTS naturalness prediction, separate from our predictor’s 0–1 pass estimates.">Naturalness <strong>${formatted(policy.naturalness)}</strong></span></div>
    <p class="schedule-label">${escaped(pattern)}</p>
    <details><summary>Show actual patch budgets</summary><p class="schedule-label">${policy.schedule.join(", ")}</p></details>
  </article>`;
}

function renderPatch(index) {
  const policy = adaptive();
  if (!Number.isInteger(index) || index < 0 || index >= policy.decisions.length) return;
  state.patch = index;
  const decision = policy.decisions[index];
  document.querySelectorAll(".patch-button").forEach((button) => button.setAttribute("aria-pressed", String(Number(button.dataset.patch) === index)));
  const start = index * state.data.patchSeconds;
  $("patch-time").textContent = `Patch ${index} · ${start.toFixed(2)}–${(start + state.data.patchSeconds).toFixed(2)} s`;
  $("patch-choice").textContent = `Selected NFE ${decision.nfe}`;
  $("patch-reason").textContent = decision.reason;
  $("range-note").hidden = !decision.outsideRange;
  $("range-note").textContent = decision.outsideRange ? "This input lies outside observed training feature ranges. The range flag is diagnostic; it does not veto this experimental policy’s choice." : "";
  $("score-bars").innerHTML = state.data.model.supportedBudgets.map((nfe) => {
    const score = decision.scores[String(nfe)];
    return `<div class="score-row" data-chosen="${nfe === decision.nfe}"><span>NFE ${nfe}</span><div class="score-track" role="meter" aria-label="Uncalibrated pass estimate for NFE ${nfe}" aria-valuemin="0" aria-valuemax="1" aria-valuenow="${score}"><div class="score-fill" style="width:${score * 100}%"></div></div><span title="Exact estimate: ${score}; ${score >= .95 ? 'at or above' : 'below'} cutoff">${score.toFixed(4)}</span></div>`;
  }).join("");
}

function selectCase(id, {updateUrl = true} = {}) {
  const selected = state.data.cases.find((item) => item.id === id);
  if (!selected) return;
  stopAll();
  state.current = selected;
  $("example-select").value = id;
  document.querySelectorAll(".example-button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.example === id)));
  $("case-tags").innerHTML = `<span>${escaped(selected.group)}</span><span>Seed ${selected.seed}</span><span>Human quality: unreviewed</span>`;
  $("case-text").textContent = selected.text;
  $("case-caption").textContent = "Matched prompt, checkpoint and initial seed";
  $("audio-grid").innerHTML = selected.policies.map(audioCard).join("");
  const policy = adaptive();
  $("schedule-summary").textContent = `${policy.switches} budget ${policy.switches === 1 ? "change" : "changes"} · ${policy.patches} patches`;
  $("patch-timeline").innerHTML = policy.decisions.map((decision) => `<button type="button" class="patch-button nfe-${decision.nfe}" data-patch="${decision.patchIndex}" aria-pressed="false" aria-label="Patch ${decision.patchIndex}, NFE ${decision.nfe}" title="Patch ${decision.patchIndex}: ${(decision.patchIndex * .16).toFixed(2)} s, NFE ${decision.nfe}">${decision.nfe}<span class="patch-index" aria-hidden="true">p${decision.patchIndex}</span></button>`).join("");
  renderPatch(0);
  if (updateUrl) {
    const url = new URL(window.location.href);
    url.searchParams.set("example", id);
    history.replaceState(null, "", url);
  }
}

async function playSelectedPatch() {
  const audio = document.querySelector('[data-mode="adaptive"] audio');
  const button = $("play-patch");
  if (!audio) return;
  button.disabled = true;
  try {
    if (audio.readyState < 1) {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {cleanup(); reject(new Error("Audio load timeout"));}, 15000);
        const loaded = () => {cleanup(); resolve();};
        const failed = () => {cleanup(); reject(new Error("Audio could not load"));};
        function cleanup() {clearTimeout(timeout); audio.removeEventListener("loadedmetadata", loaded); audio.removeEventListener("error", failed);}
        audio.addEventListener("loadedmetadata", loaded, {once: true});
        audio.addEventListener("error", failed, {once: true});
        audio.load();
      });
    }
    audio.currentTime = Math.min(state.patch * state.data.patchSeconds, Math.max(0, audio.duration - .01));
    await audio.play();
    button.textContent = "Listen from this patch";
  } catch {
    button.textContent = "Use the adaptive audio player above";
  } finally {button.disabled = false;}
}

function validate(data) {
  if (data.schema !== "watai-recorded-demo-v1" || data.cases.length !== 10) throw new Error("Unsupported demo snapshot");
  for (const item of data.cases) {
    if (item.policies.length !== 4) throw new Error("Missing comparison policy");
    for (const policy of item.policies) {
      if (policy.humanQuality !== null || policy.schedule.length !== policy.patches
          || policy.schedule.reduce((a, b) => a + b, 0) !== policy.evaluations
          || !/^assets\/audio\/[0-9a-f]{64}\.wav$/.test(policy.audio)) throw new Error("Invalid comparison evidence");
      if (policy.id === "adaptive" && (policy.decisions.length !== policy.patches
          || policy.decisions.some((d, i) => d.patchIndex !== i || d.nfe !== policy.schedule[i]))) throw new Error("Invalid adaptive trace");
    }
  }
}

async function init() {
  try {
    const response = await fetch("data/demo.json");
    if (!response.ok) throw new Error(`Demo data returned ${response.status}`);
    state.data = await response.json();
    validate(state.data);
    $("example-select").innerHTML = state.data.cases.map((item) => `<option value="${escaped(item.id)}">${escaped(item.text)}</option>`).join("");
    $("example-list").innerHTML = state.data.cases.map((item) => `<button type="button" class="example-button" data-example="${escaped(item.id)}" aria-pressed="false"><span>${escaped(item.text)}</span><small>${escaped(item.group)}</small></button>`).join("");
    $("example-select").addEventListener("change", (event) => selectCase(event.target.value));
    $("example-list").addEventListener("click", (event) => {const button = event.target.closest("[data-example]"); if (button) selectCase(button.dataset.example);});
    $("patch-timeline").addEventListener("click", (event) => {const button = event.target.closest("[data-patch]"); if (button) renderPatch(Number(button.dataset.patch));});
    $("reset-audio").addEventListener("click", () => {stopAll(); document.querySelectorAll("audio").forEach((audio) => {if (audio.readyState > 0) audio.currentTime = 0;});});
    $("play-patch").addEventListener("click", playSelectedPatch);
    document.addEventListener("play", (event) => {
      if (event.target instanceof HTMLAudioElement) document.querySelectorAll("audio").forEach((audio) => {if (audio !== event.target) audio.pause();});
    }, true);
    const requested = new URL(window.location.href).searchParams.get("example");
    selectCase(state.data.cases.some((c) => c.id === requested) ? requested : state.data.defaultCase, {updateUrl: false});
    $("load-status").hidden = true;
    $("demo").hidden = false;
    document.documentElement.dataset.demoReady = "true";
  } catch (error) {
    $("load-status").textContent = "The examples could not load. Try refreshing, or open the comparison PDF below. For a local checkout, use the HTTP preview command in the README.";
    $("load-status").classList.add("error");
    $("load-status").setAttribute("role", "alert");
    console.error(error);
  }
}

init();
