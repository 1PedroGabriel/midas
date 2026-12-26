import { randomBytes } from "node:crypto";

const en = {
  lang: "en",
  title: "Vision Studio",
  brandTag: "Vision",
  backApp: "Back to my app →",
  openApp: "Open my app →",

  // Auth gate
  noTokenTitle: "Open Vision from Midas",
  noTokenBody:
    "This studio needs an active local session token. Launch it from your terminal or agent to calibrate eye tracking.",
  noTokenHint: "Run /midas vision or npx midas-ui vision",

  // Stage labels
  stage1: "Setup",
  stage2: "Adaptation",
  stage3: "Live test",

  // Stage 1 — Setup & Environment
  s1Title: "Prepare your environment",
  s1Subtitle:
    "Local eye-tracking runs entirely in your browser. Nothing leaves your machine.",
  modelChecking: "Checking local model…",
  modelDownloading: "Downloading local model… {pct}%",
  modelReady: "Local model ready",
  modelError: "Could not download the local model",
  retry: "Retry",
  camWaiting: "Starting webcam…",
  camReady: "Camera active",
  camDenied: "Camera permission denied. Allow camera access and retry.",
  camUnavailable: "No camera found. Connect a webcam and retry.",
  camError: "Could not start the webcam",
  camPlaceholder: "Allow webcam access to preview face & eye tracking",
  camLoadingModel: "Preparing face tracker…",
  pillFace: "Face",
  pillFaceOk: "Detected",
  pillFaceMiss: "Missing",
  pillEyes: "Eyes",
  pillEyesOk: "Visible",
  pillEyesBlink: "Blink / hidden",
  pillPose: "Head pose",
  pillPoseWait: "Waiting…",
  poseYaw: "Yaw",
  posePitch: "Pitch",
  poseDist: "Dist",
  pillProfile: "Saved profile",
  profileNone: "None yet",
  profileReady: "{n} samples",
  profileReadyAcc: "{n} samples · ±{px} px",
  btnStart: "Start adaptation (20s)",
  btnGoTest: "Go straight to test",
  hintPrepare: "Waiting for model and camera…",
  hintFaceFirst: "Center your face in the frame to begin.",
  tipLight: "Keep even light on your face and sit at your normal viewing distance.",

  // Stage 2 — Calibration Overlay
  phaseATitle: "Phase A · Follow the dot",
  phaseAHint: "Keep your eyes on the glowing dot as it glides across the screen.",
  phaseAPoint: "Point {i} of {n}",
  phaseBTitle: "Phase B · Move your head freely",
  phaseBHint:
    "Keep looking at the dot while gently turning left, right, up/down, and leaning closer/farther.",
  phaseBPoint: "Anchor {i} of {n}",
  phaseBOnlyTitle: "Extra head poses",
  arcLeft: "Left",
  arcRight: "Right",
  arcVertical: "Up / Down",
  arcDepth: "Closer / Farther",
  calCancel: "Cancel (Esc)",
  calSkipHint: "Click the dot to advance",
  calSaving: "Saving calibration…",
  calSaveError: "Could not save profile locally.",

  // Stage 3 — Test & Refinement Arena
  s3Title: "Free test in your environment",
  s3Subtitle:
    "Look around and click any card to keep refining accuracy in real time. Move your head naturally.",
  metricAcc: "Estimated accuracy",
  metricAccVal: "±{px} px",
  metricFreedom: "Head freedom",
  metricSamples: "Samples",
  metricHead: "Head pose",
  headEncourage: "Move freely",
  gazeLive: "Tracking",
  gazePaused: "No face",
  clickRefined: "Refined · {n} samples",
  voiceTitle: "Voice + Gaze test",
  voiceHint: "Hold Alt+V or click the mic while looking at any card.",
  voiceBtn: "Speak",
  voiceListening: "Listening…",
  voiceProcessing: "Transcribing…",
  voiceReady: "Ready",
  voiceNoCard: "Look at a card first",
  voiceContextLabel: "Context sent to agent",
  voiceEmptySpeech: "No speech detected. Try again.",
  voiceMicDenied: "Microphone permission denied.",
  voiceMicError: "Microphone error: {msg}",
  voicePlaceholder: "Your spoken request will appear here with the gazed card.",
  btnTrainHead: "+ Train more head poses",
  btnRedo: "Redo adaptation",
  btnReset: "Reset profile",
  btnResetConfirm: "Confirm reset?",
  resetDone: "Profile cleared",

  // 6 test dashboard cards
  cards: [
    {
      title: "Revenue",
      metric: "$48.2k",
      badge: "+12.4%",
      desc: "Monthly recurring revenue across active plans.",
      btn: "Open report",
    },
    {
      title: "Active users",
      metric: "3,842",
      badge: "+6.1%",
      desc: "People signed in over the last 24 hours.",
      btn: "View cohort",
    },
    {
      title: "Conversion",
      metric: "4.8%",
      badge: "+0.4%",
      desc: "Trial accounts upgraded to paid workspaces.",
      btn: "Inspect funnel",
    },
    {
      title: "Latency",
      metric: "142 ms",
      badge: "P95",
      desc: "Median API response time in production.",
      btn: "Check traces",
    },
    {
      title: "Support tickets",
      metric: "18",
      badge: "3 urgent",
      desc: "Open conversations waiting for a reply.",
      btn: "Triage queue",
    },
    {
      title: "Latest deploy",
      metric: "v2.14",
      badge: "Healthy",
      desc: "All checks green on the primary cluster.",
      btn: "View rollout",
    },
  ],
};

const pt = {
  lang: "pt-BR",
  title: "Vision Studio",
  brandTag: "Vision",
  backApp: "Voltar ao meu app →",
  openApp: "Abrir meu app →",

  // Auth gate
  noTokenTitle: "Abra o Vision pelo Midas",
  noTokenBody:
    "Este estúdio precisa de uma sessão local ativa. Inicie pelo terminal ou pelo seu agente para calibrar o olhar.",
  noTokenHint: "Execute /midas vision ou npx midas-ui vision",

  // Stage labels
  stage1: "Preparação",
  stage2: "Adaptação",
  stage3: "Teste livre",

  // Stage 1 — Setup & Environment
  s1Title: "Prepare seu ambiente",
  s1Subtitle:
    "O rastreamento ocular roda 100% no seu navegador. Nada sai da sua máquina.",
  modelChecking: "Verificando modelo local…",
  modelDownloading: "Baixando modelo local… {pct}%",
  modelReady: "Modelo local pronto",
  modelError: "Não foi possível baixar o modelo local",
  retry: "Tentar de novo",
  camWaiting: "Iniciando webcam…",
  camReady: "Câmera ativa",
  camDenied: "Permissão de câmera negada. Libere o acesso e tente de novo.",
  camUnavailable: "Nenhuma câmera encontrada. Conecte uma webcam e tente de novo.",
  camError: "Não foi possível iniciar a webcam",
  camPlaceholder: "Permita o acesso à webcam para ver o rosto e os olhos",
  camLoadingModel: "Carregando rastreador facial…",
  pillFace: "Rosto",
  pillFaceOk: "Detectado",
  pillFaceMiss: "Ausente",
  pillEyes: "Olhos",
  pillEyesOk: "Visíveis",
  pillEyesBlink: "Piscada / ocultos",
  pillPose: "Posição da cabeça",
  pillPoseWait: "Aguardando…",
  poseYaw: "Yaw",
  posePitch: "Pitch",
  poseDist: "Distância",
  pillProfile: "Perfil salvo",
  profileNone: "Nenhum ainda",
  profileReady: "{n} amostras",
  profileReadyAcc: "{n} amostras · ±{px} px",
  btnStart: "Iniciar adaptação (20s)",
  btnGoTest: "Ir direto ao teste",
  hintPrepare: "Aguardando modelo e câmera…",
  hintFaceFirst: "Centralize seu rosto na câmera para começar.",
  tipLight: "Mantenha boa iluminação no rosto e sente na sua distância normal.",

  // Stage 2 — Calibration Overlay
  phaseATitle: "Fase A · Olhar na tela",
  phaseAHint: "Acompanhe o ponto luminoso com os olhos enquanto ele percorre a tela.",
  phaseAPoint: "Ponto {i} de {n}",
  phaseBTitle: "Fase B · Cabeça livre",
  phaseBHint:
    "Continue olhando para o ponto enquanto move a cabeça para esquerda, direita, cima/baixo e mais perto/longe.",
  phaseBPoint: "Âncora {i} de {n}",
  phaseBOnlyTitle: "Treinar mais poses de cabeça",
  arcLeft: "Esquerda",
  arcRight: "Direita",
  arcVertical: "Cima / Baixo",
  arcDepth: "Perto / Longe",
  calCancel: "Cancelar (Esc)",
  calSkipHint: "Clique no ponto para avançar",
  calSaving: "Salvando calibração…",
  calSaveError: "Não foi possível salvar o perfil local.",

  // Stage 3 — Test & Refinement Arena
  s3Title: "Teste livre no seu ambiente",
  s3Subtitle:
    "Olhe ao redor e clique em qualquer card para refinar a precisão em tempo real. Mova a cabeça naturalmente.",
  metricAcc: "Precisão estimada",
  metricAccVal: "±{px} px",
  metricFreedom: "Liberdade de cabeça",
  metricSamples: "Amostras",
  metricHead: "Posição da cabeça",
  headEncourage: "Mova livremente",
  gazeLive: "Rastreando",
  gazePaused: "Sem rosto",
  clickRefined: "Refinado · {n} amostras",
  voiceTitle: "Teste Voz + Olhar",
  voiceHint: "Segure Alt+V ou clique no microfone enquanto olha para um card.",
  voiceBtn: "Falar",
  voiceListening: "Ouvindo…",
  voiceProcessing: "Transcrevendo…",
  voiceReady: "Pronto",
  voiceNoCard: "Olhe para um card primeiro",
  voiceContextLabel: "Contexto que iria pro agente",
  voiceEmptySpeech: "Nenhuma fala detectada. Tente de novo.",
  voiceMicDenied: "Permissão do microfone negada.",
  voiceMicError: "Erro no microfone: {msg}",
  voicePlaceholder: "Sua fala aparecerá aqui junto com o card que você olhava.",
  btnTrainHead: "+ Treinar mais poses de cabeça",
  btnRedo: "Refazer adaptação",
  btnReset: "Resetar perfil",
  btnResetConfirm: "Confirmar reset?",
  resetDone: "Perfil apagado",

  // 6 test dashboard cards
  cards: [
    {
      title: "Receita",
      metric: "R$ 48,2k",
      badge: "+12,4%",
      desc: "Receita recorrente mensal nos planos ativos.",
      btn: "Abrir relatório",
    },
    {
      title: "Usuários ativos",
      metric: "3.842",
      badge: "+6,1%",
      desc: "Pessoas conectadas nas últimas 24 horas.",
      btn: "Ver coorte",
    },
    {
      title: "Conversão",
      metric: "4,8%",
      badge: "+0,4%",
      desc: "Contas em teste que migraram para planos pagos.",
      btn: "Ver funil",
    },
    {
      title: "Latência",
      metric: "142 ms",
      badge: "P95",
      desc: "Tempo mediano de resposta da API em produção.",
      btn: "Ver traces",
    },
    {
      title: "Chamados",
      metric: "18",
      badge: "3 urgentes",
      desc: "Conversas abertas aguardando resposta.",
      btn: "Abrir fila",
    },
    {
      title: "Último deploy",
      metric: "v2.14",
      badge: "Saudável",
      desc: "Todas as verificações verdes no cluster principal.",
      btn: "Ver rollout",
    },
  ],
};

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");

const emblemSvg = `<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M4.5 14.5V5.5l5.5 5.2 5.5-5.2v9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const eyeSvg = `<svg viewBox="0 0 20 20" width="22" height="22" aria-hidden="true"><path d="M2.2 10S5.3 4.8 10 4.8 17.8 10 17.8 10s-3.1 5.2-7.8 5.2S2.2 10 2.2 10z"/><circle cx="10" cy="10" r="2.4"/></svg>`;
const micSvg = `<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><rect x="7.5" y="2.8" width="5" height="8.6" rx="2.5"/><path d="M4.8 9.8a5.2 5.2 0 0 0 10.4 0M10 15v2.4M7.2 17.4h5.6"/></svg>`;
const headRingSvg = `<svg class="head-ring" viewBox="0 0 120 120" width="120" height="120" aria-hidden="true">
  <circle class="ring-track" cx="60" cy="60" r="48"/>
  <path id="arcVertical" class="ring-arc" d="M34.56 19.3 A48 48 0 0 1 85.44 19.3"/>
  <path id="arcRight" class="ring-arc" d="M100.7 34.56 A48 48 0 0 1 100.7 85.44"/>
  <path id="arcDepth" class="ring-arc" d="M85.44 100.7 A48 48 0 0 1 34.56 100.7"/>
  <path id="arcLeft" class="ring-arc" d="M19.3 85.44 A48 48 0 0 1 19.3 34.56"/>
  <circle id="pursuitArc" class="pursuit-arc" cx="60" cy="60" r="30" pathLength="100" hidden/>
</svg>`;

const css = `:root{
  color-scheme:light dark;
  --bg:#f8f8fa;
  --surface:#ffffff;
  --well:#f2f3f6;
  --bar-bg:rgba(248,248,250,.84);
  --fg:#111216;
  --muted:#5c6070;
  --line:rgba(17,18,22,.09);
  --line-strong:rgba(17,18,22,.16);
  --accent:#5b5bd6;
  --accent-hover:#4e4ec8;
  --accent-fg:#ffffff;
  --accent-soft:color-mix(in srgb,var(--accent) 10%,transparent);
  --accent-text:#4444b8;
  --ok:#0d7a54;
  --ok-soft:color-mix(in srgb,var(--ok) 12%,transparent);
  --ok-line:color-mix(in srgb,var(--ok) 28%,transparent);
  --bad:#c81940;
  --bad-bg:#c81940;
  --bad-hover:#ad1436;
  --bad-soft:color-mix(in srgb,var(--bad) 11%,transparent);
  --warn:#9c5200;
  --warn-soft:color-mix(in srgb,var(--warn) 11%,transparent);
  --shadow:0 1px 2px rgba(17,18,22,.04),0 10px 28px -12px rgba(17,18,22,.1);
}
@media (prefers-color-scheme:dark){
  :root{
    --bg:#0e0f12;
    --surface:#16171d;
    --well:#111217;
    --bar-bg:rgba(14,15,18,.84);
    --fg:#f2f3f5;
    --muted:#9397a8;
    --line:rgba(255,255,255,.09);
    --line-strong:rgba(255,255,255,.16);
    --accent:#625fd6;
    --accent-hover:#5653c9;
    --accent-fg:#ffffff;
    --accent-soft:color-mix(in srgb,var(--accent) 16%,transparent);
    --accent-text:#a8a5ff;
    --ok:#34d399;
    --ok-soft:color-mix(in srgb,var(--ok) 14%,transparent);
    --ok-line:color-mix(in srgb,var(--ok) 32%,transparent);
    --bad:#fb7185;
    --bad-bg:#dc2646;
    --bad-hover:#c41e3d;
    --bad-soft:color-mix(in srgb,var(--bad) 14%,transparent);
    --warn:#f59e0b;
    --warn-soft:color-mix(in srgb,var(--warn) 14%,transparent);
    --shadow:inset 0 1px 0 rgba(255,255,255,.05),0 14px 36px -14px rgba(0,0,0,.6);
  }
}
*,*::before,*::after{box-sizing:border-box}
[hidden]{display:none !important}
html{scroll-behavior:smooth}
body{
  margin:0;
  min-height:100dvh;
  background:var(--bg);
  color:var(--fg);
  font:14px/1.55 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;
  -webkit-font-smoothing:antialiased;
  text-rendering:optimizeLegibility;
  padding:24px 20px 64px;
}
main{max-width:980px;margin:0 auto}
svg{fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;flex:none}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-variant-numeric:tabular-nums}

/* Top bar */
.top{
  display:flex;align-items:center;justify-content:space-between;
  flex-wrap:wrap;gap:12px 16px;margin-bottom:24px;
}
.brand-group{display:inline-flex;align-items:center;gap:10px}
.brand{
  display:inline-flex;align-items:center;gap:9px;
  font-weight:600;font-size:13.5px;letter-spacing:-.015em;color:var(--fg);
}
.emblem{
  width:24px;height:24px;border-radius:7px;
  background:var(--accent);color:var(--accent-fg);
  display:inline-flex;align-items:center;justify-content:center;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.26),0 1px 3px rgba(0,0,0,.18);
}
.brand-pill{
  padding:2px 8px;border-radius:999px;
  background:var(--well);border:1px solid var(--line);
  color:var(--muted);font-size:11.5px;font-weight:600;letter-spacing:-.01em;
}
.top-right{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.steps{
  display:inline-flex;align-items:center;gap:4px;
  padding:3px;border-radius:999px;
  background:var(--well);border:1px solid var(--line);
}
.step{
  padding:3px 10px;border-radius:999px;
  font-size:11.5px;font-weight:600;color:var(--muted);
  transition:background .16s ease,color .16s ease;
}
.step.active{
  background:var(--surface);color:var(--fg);
  box-shadow:0 1px 2px rgba(0,0,0,.08);
}
.step.done{color:var(--ok)}

/* Headers & cards */
header.head{margin-bottom:20px}
h1{font-size:22px;font-weight:650;letter-spacing:-.025em;line-height:1.25;margin:0 0 6px}
.intro{margin:0;color:var(--muted);font-size:14px}
.card{
  background:var(--surface);
  border:1px solid var(--line);
  border-radius:12px;
  box-shadow:var(--shadow);
}

/* Buttons & links */
button,.btn-link{
  display:inline-flex;align-items:center;justify-content:center;gap:7px;
  font:inherit;font-size:13.5px;font-weight:600;line-height:1.3;
  min-height:38px;padding:8px 16px;
  border-radius:8px;border:1px solid transparent;
  cursor:pointer;text-decoration:none;white-space:nowrap;
  transition:background .15s ease,color .15s ease,border-color .15s ease,box-shadow .15s ease,transform .08s ease;
}
button{
  background:var(--accent);color:var(--accent-fg);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 1px 2px rgba(0,0,0,.14);
}
button:hover:not(:disabled){background:var(--accent-hover)}
button:active:not(:disabled),.btn-link:active{transform:scale(.985)}
button:disabled{
  opacity:.5;cursor:not-allowed;box-shadow:none;
}
button.ghost,.btn-link{
  background:var(--surface);color:var(--fg);
  border-color:var(--line-strong);box-shadow:none;
}
button.ghost:hover:not(:disabled),.btn-link:hover{background:var(--well)}
button.danger{
  background:var(--bad-bg);color:#ffffff;border-color:var(--bad-bg);
}
button.danger:hover:not(:disabled){background:var(--bad-hover);border-color:var(--bad-hover)}
button.sm,.btn-link.sm{min-height:32px;padding:5px 12px;font-size:12.5px;border-radius:7px}
a:focus-visible,button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}

/* Auth gate */
.state-card{
  max-width:520px;margin:48px auto 0;padding:30px 26px;
  background:var(--surface);border:1px solid var(--line);
  border-radius:14px;box-shadow:var(--shadow);
}
.state-icon{
  width:42px;height:42px;border-radius:11px;margin-bottom:14px;
  display:inline-flex;align-items:center;justify-content:center;
  color:var(--accent-text);background:var(--accent-soft);
  border:1px solid color-mix(in srgb,var(--accent) 24%,transparent);
}
.state-card h1{font-size:20px;margin:0 0 8px}
.state-card p{margin:0 0 14px;color:var(--muted)}
.cmd-chip{
  display:inline-block;padding:8px 12px;border-radius:8px;
  background:var(--well);border:1px solid var(--line);
  font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  font-size:12.5px;color:var(--fg);
}

/* Stage 1 layout */
.setup-grid{
  display:grid;grid-template-columns:minmax(0,1.2fr) minmax(260px,.85fr);gap:16px;
  align-items:start;
}
.cam-card{overflow:hidden;position:relative;padding:0}
.cam-frame{
  position:relative;aspect-ratio:4/3;width:100%;
  background:var(--well);overflow:hidden;
}
.cam-frame video{
  width:100%;height:100%;object-fit:cover;display:block;
  transform:scaleX(-1);
}
.cam-placeholder{
  position:absolute;inset:0;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;
  padding:24px;text-align:center;color:var(--muted);font-size:13px;
  background:var(--well);
}
.cam-badge{
  position:absolute;top:12px;left:12px;
  display:inline-flex;align-items:center;gap:6px;
  padding:4px 10px;border-radius:999px;
  background:color-mix(in srgb,var(--bg) 82%,transparent);
  backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
  border:1px solid var(--line);
  font-size:12px;font-weight:500;color:var(--fg);
}
.dot-ind{width:7px;height:7px;border-radius:999px;background:var(--muted);flex:none}
.dot-ind.ok{background:var(--ok)}
.dot-ind.warn{background:var(--warn)}
.dot-ind.bad{background:var(--bad)}
.cam-foot{
  padding:11px 14px;border-top:1px solid var(--line);
  font-size:12.5px;color:var(--muted);
  display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
}

.status-panel{padding:18px;display:flex;flex-direction:column;gap:14px}
.progress-box{
  padding:12px;border-radius:10px;
  background:var(--well);border:1px solid var(--line);
}
.progress-head{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  font-size:12.5px;font-weight:500;margin-bottom:8px;
}
.progress-track{
  height:6px;border-radius:999px;overflow:hidden;
  background:color-mix(in srgb,var(--fg) 8%,transparent);
}
.progress-fill{
  height:100%;width:0%;border-radius:999px;
  background:var(--accent);
  transition:width .22s ease;
}
.progress-fill.ok{background:var(--ok)}
.progress-fill.bad{background:var(--bad)}
.progress-err{
  margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;
  font-size:12px;color:var(--bad);
}

.pills{display:grid;gap:8px}
.pill-row{
  display:flex;align-items:center;justify-content:space-between;gap:10px;
  padding:9px 12px;border-radius:9px;
  background:var(--well);border:1px solid var(--line);
  font-size:13px;
}
.pill-label{color:var(--muted);font-weight:500}
.pill-val{
  display:inline-flex;align-items:center;gap:6px;
  font-weight:600;color:var(--fg);font-size:12.5px;
  font-variant-numeric:tabular-nums;
}
.pill-val.ok{color:var(--ok)}
.pill-val.warn{color:var(--warn)}
.pill-val.bad{color:var(--bad)}

.pose-viz{
  padding:10px 12px;border-radius:9px;
  background:var(--well);border:1px solid var(--line);
  display:flex;flex-direction:column;gap:8px;
}
.pose-viz-head{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  font-size:12.5px;color:var(--muted);font-weight:500;
}
.pose-bars{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.pose-axis{display:flex;flex-direction:column;gap:4px}
.pose-axis-top{
  display:flex;align-items:center;justify-content:space-between;
  font-size:11px;color:var(--muted);font-variant-numeric:tabular-nums;
}
.axis-track{
  position:relative;height:5px;border-radius:999px;
  background:color-mix(in srgb,var(--fg) 10%,transparent);overflow:hidden;
}
.axis-marker{
  position:absolute;top:0;bottom:0;width:8px;margin-left:-4px;border-radius:999px;
  background:var(--accent);left:50%;
  transition:left .08s linear;
}
.axis-marker.dist{width:auto;margin-left:0;left:0;background:var(--ok)}

.setup-actions{display:flex;flex-direction:column;gap:8px;margin-top:2px}
.setup-hint{font-size:12px;color:var(--muted);text-align:center;min-height:18px}

/* Stage 2 — Fullscreen Calibration Overlay */
#cal{
  position:fixed;inset:0;z-index:50;
  background:var(--bg);
  display:flex;flex-direction:column;
  user-select:none;overflow:hidden;
}
.cal-progress-line{
  position:absolute;top:0;left:0;right:0;height:3px;
  background:color-mix(in srgb,var(--fg) 6%,transparent);
}
.cal-progress-bar{
  height:100%;width:0%;background:var(--accent);
  transition:width .25s ease;
}
.cal-hud{
  position:relative;z-index:2;
  display:flex;align-items:flex-start;justify-content:space-between;gap:14px;
  padding:20px 24px 0;pointer-events:none;
}
.cal-info{max-width:460px}
.cal-badge{
  display:inline-flex;align-items:center;gap:8px;
  padding:4px 10px;border-radius:999px;
  background:var(--surface);border:1px solid var(--line);
  font-size:12px;font-weight:600;color:var(--fg);margin-bottom:8px;
}
.cal-count{color:var(--muted);font-weight:500;font-variant-numeric:tabular-nums}
.cal-hint{margin:0;font-size:13.5px;color:var(--muted)}
.cal-arcs-legend{
  display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;
}
.arc-chip{
  display:inline-flex;align-items:center;gap:5px;
  padding:3px 9px;border-radius:999px;
  background:var(--surface);border:1px solid var(--line);
  font-size:11.5px;font-weight:600;color:var(--muted);
  transition:color .18s ease,background .18s ease,border-color .18s ease;
}
.arc-chip.done{
  color:var(--ok);background:var(--ok-soft);border-color:var(--ok-line);
}
.cal-cancel-wrap{pointer-events:auto}
.cal-footer{
  position:fixed;bottom:18px;left:0;right:0;text-align:center;
  font-size:12px;color:var(--muted);pointer-events:none;
}

#calTarget{
  position:fixed;left:50%;top:50%;
  width:120px;height:120px;
  margin:-60px 0 0 -60px;
  display:flex;align-items:center;justify-content:center;
  cursor:pointer;z-index:3;
  will-change:transform;
}
#calTarget:focus-visible{outline:2px solid var(--accent);outline-offset:6px;border-radius:999px}
.head-ring{
  position:absolute;inset:0;width:120px;height:120px;
  overflow:visible;pointer-events:none;
}
.ring-track{
  stroke:color-mix(in srgb,var(--fg) 10%,transparent);
  stroke-width:4;fill:none;
}
.ring-arc{
  stroke:color-mix(in srgb,var(--fg) 14%,transparent);
  stroke-width:5.5;stroke-linecap:round;fill:none;
  transition:stroke .2s ease;
}
.ring-arc.done{stroke:var(--ok)}
.pursuit-arc{
  stroke:var(--accent);stroke-width:3.5;stroke-linecap:round;fill:none;
  transform:rotate(-90deg);transform-origin:60px 60px;
  stroke-dasharray:100;stroke-dashoffset:100;
  transition:stroke-dashoffset .12s linear;
}
.cal-dot{
  width:22px;height:22px;border-radius:999px;
  background:var(--accent);
  box-shadow:0 0 0 6px var(--accent-soft),0 0 24px color-mix(in srgb,var(--accent) 48%,transparent);
  transition:transform .16s ease,background .2s ease;
}
.cal-dot.pulse{animation:cal-pulse 1.5s ease-in-out infinite}
.cal-dot.saving{background:var(--ok);transform:scale(1.15)}
@keyframes cal-pulse{
  0%,100%{box-shadow:0 0 0 6px var(--accent-soft),0 0 20px color-mix(in srgb,var(--accent) 42%,transparent)}
  50%{box-shadow:0 0 0 11px var(--accent-soft),0 0 28px color-mix(in srgb,var(--accent) 55%,transparent)}
}

/* Stage 3 — Live Test & Refinement Arena */
.metrics-strip{
  display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;
  margin-bottom:16px;
}
.metric-box{
  padding:12px 14px;border-radius:11px;
  background:var(--surface);border:1px solid var(--line);
  box-shadow:var(--shadow);
  display:flex;flex-direction:column;gap:4px;min-width:0;
}
.metric-label{font-size:11.5px;font-weight:600;color:var(--muted)}
.metric-val{
  font-size:17px;font-weight:650;letter-spacing:-.02em;
  color:var(--fg);font-variant-numeric:tabular-nums;
  display:flex;align-items:center;gap:7px;flex-wrap:wrap;
}
.metric-sub{font-size:11.5px;color:var(--muted);font-variant-numeric:tabular-nums}

.arena-grid{
  display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;
  margin-bottom:16px;
}
.test-card{
  position:relative;
  padding:16px;border-radius:12px;
  background:var(--surface);border:1px solid var(--line);
  box-shadow:var(--shadow);
  display:flex;flex-direction:column;gap:10px;
  cursor:pointer;
  transition:border-color .14s ease,box-shadow .14s ease,background .14s ease,transform .08s ease;
}
.test-card:hover{border-color:var(--line-strong)}
.test-card.gazed{
  border-color:var(--accent);
  box-shadow:0 0 0 3px var(--accent-soft),var(--shadow);
}
.test-card.frozen{
  border-color:var(--ok);
  box-shadow:0 0 0 3px var(--ok-soft),var(--shadow);
}
.tc-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.tc-title{font-size:13px;font-weight:600;color:var(--muted)}
.tc-badge{
  padding:2px 8px;border-radius:999px;
  background:var(--well);border:1px solid var(--line);
  font-size:11px;font-weight:600;color:var(--fg);white-space:nowrap;
}
.tc-metric{
  font-size:24px;font-weight:680;letter-spacing:-.03em;
  color:var(--fg);font-variant-numeric:tabular-nums;line-height:1.15;
}
.tc-desc{margin:0;font-size:12.5px;color:var(--muted);flex:1}
.tc-foot{display:flex;align-items:center;justify-content:flex-start}

/* Voice + Gaze Test Card */
.voice-card{
  padding:16px 18px;margin-bottom:16px;
  display:flex;flex-direction:column;gap:12px;
}
.voice-top{
  display:flex;align-items:center;justify-content:space-between;
  flex-wrap:wrap;gap:10px 14px;
}
.voice-title{font-size:14px;font-weight:650;letter-spacing:-.01em}
.voice-hint{font-size:12.5px;color:var(--muted);margin-top:2px}
.voice-controls{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.voice-status{font-size:12px;font-weight:500;color:var(--muted)}
.voice-status.live{color:var(--ok)}
.voice-status.bad{color:var(--bad)}
#micBtn.listening{
  background:var(--bad-bg);border-color:var(--bad-bg);color:#fff;
  box-shadow:0 0 0 4px var(--bad-soft);
}
.voice-preview{
  padding:12px 14px;border-radius:10px;
  background:var(--well);border:1px solid var(--line);
  display:flex;flex-direction:column;gap:6px;
}
.vp-row{
  display:flex;align-items:center;gap:8px;flex-wrap:wrap;
  font-size:12.5px;color:var(--muted);
}
.vp-target{
  display:inline-flex;align-items:center;gap:5px;
  padding:2px 8px;border-radius:6px;
  background:var(--accent-soft);color:var(--accent-text);
  font-weight:600;font-size:12px;
}
.vp-speech{
  font-size:14px;color:var(--fg);font-weight:500;line-height:1.45;
}
.vp-speech.muted{color:var(--muted);font-weight:400}

/* Stage 3 action footer */
.arena-actions{
  display:flex;align-items:center;justify-content:space-between;
  flex-wrap:wrap;gap:10px;
}
.arena-actions-left{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.toast{
  font-size:12.5px;font-weight:500;color:var(--ok);
  min-height:18px;
}

/* Live gaze halo & confirmation ring */
#gazeDot{
  position:fixed;left:0;top:0;width:28px;height:28px;
  margin:-14px 0 0 -14px;border-radius:999px;
  background:color-mix(in srgb,var(--accent) 22%,transparent);
  border:2px solid color-mix(in srgb,var(--accent) 68%,transparent);
  box-shadow:0 0 18px color-mix(in srgb,var(--accent) 32%,transparent);
  pointer-events:none;z-index:40;will-change:transform;
}
#confirmRing{
  position:fixed;left:0;top:0;width:16px;height:16px;
  margin:-8px 0 0 -8px;border-radius:999px;
  border:2px solid var(--ok);
  pointer-events:none;z-index:45;opacity:0;
}
#confirmRing.flash{animation:confirm-flash .52s ease-out forwards}
@keyframes confirm-flash{
  0%{opacity:.95;transform:scale(.8)}
  100%{opacity:0;transform:scale(3.4)}
}

@media (max-width:860px){
  .setup-grid{grid-template-columns:1fr}
  .metrics-strip{grid-template-columns:repeat(2,minmax(0,1fr))}
  .arena-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (max-width:540px){
  body{padding:16px 14px 48px}
  .arena-grid{grid-template-columns:1fr}
  .metrics-strip{grid-template-columns:1fr 1fr}
  .cal-hud{flex-direction:column;padding:16px 16px 0}
}
@media (prefers-reduced-motion:reduce){
  html{scroll-behavior:auto}
  .cal-dot.pulse,#confirmRing.flash{animation:none}
  button,.btn-link,.test-card,.progress-fill,.axis-marker,.ring-arc{transition:none}
}`;

const clientScript = `
import {
  extractGazeFeatures,
  extractPoseInfo,
  GazeCalibrator,
  OneEuroFilter,
} from "/__midas/gaze/math.js";

const T = JSON.parse(document.getElementById("midas-i18n").textContent);
const HAS_APP = document.documentElement.dataset.hasApp === "1";

const SESSION_KEY = "midas:session";
const STATUS_URL = "/__midas/gaze/status";
const SETUP_URL = "/__midas/gaze/setup";
const PROFILE_URL = "/__midas/gaze/profile";
const TRANSCRIBE_URL = "/__midas/transcribe";
const BUNDLE_URL = "/__midas/gaze/assets/vision_bundle.mjs";
const WASM_URL = "/__midas/gaze/assets/wasm";
const MODEL_URL = "/__midas/gaze/assets/face_landmarker.task";

const POLL_MS = 400;
const CLICK_MAX_AGE_MS = 300;
const SAVE_THROTTLE_MS = 1600;
const MAX_ANCHOR_SAMPLES = 7;
const SETTLE_MS = 350;
const CHECKPOINT_HOLD_MS = 1100;
const MAX_HEAD_SAMPLES = 40;
const HEAD_ANCHOR_TIMEOUT_MS = 9000;

// Snake order across 3x3 screen grid for smooth pursuit
const PHASE_A_POINTS = [
  [0.12, 0.12], [0.5, 0.12], [0.88, 0.12],
  [0.88, 0.5],  [0.5, 0.5],  [0.12, 0.5],
  [0.12, 0.88], [0.5, 0.88], [0.88, 0.88],
];
const PHASE_B_POINTS = [
  [0.5, 0.5],
  [0.22, 0.5],
  [0.78, 0.5],
];

const $ = (id) => document.getElementById(id);
const fmt = (tpl, vars = {}) =>
  String(tpl).replace(/\\{(\\w+)\\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ""));

// 1. Auth bootstrap
function bootstrapToken() {
  const hash = location.hash || "";
  const m = hash.match(/#midas=([0-9a-f]{64})(?:&|$)/i);
  if (m) {
    const tok = m[1].toLowerCase();
    try { sessionStorage.setItem(SESSION_KEY, tok); } catch {}
    try { history.replaceState(null, "", location.pathname + location.search); } catch {}
    return tok;
  }
  try {
    const saved = sessionStorage.getItem(SESSION_KEY);
    if (saved && /^[0-9a-f]{64}$/i.test(saved)) return saved.toLowerCase();
  } catch {}
  return "";
}

const TOKEN = bootstrapToken();

if (!TOKEN) {
  $("authGate").hidden = false;
  $("studio").hidden = true;
} else {
  $("authGate").hidden = true;
  $("studio").hidden = false;
  boot();
}

function authHeaders(extra = {}) {
  return { Authorization: "Bearer " + TOKEN, ...extra };
}

function getPose(feat, landmarks, matrix) {
  let p = null;
  if (typeof extractPoseInfo === "function") {
    try { p = extractPoseInfo(feat); } catch {}
    if ((!p || !Number.isFinite(p.yaw)) && landmarks) {
      try { p = extractPoseInfo(landmarks, matrix); } catch {}
    }
  }
  if (p && Number.isFinite(p.yaw) && Number.isFinite(p.pitch)) {
    return {
      yaw: p.yaw,
      pitch: p.pitch,
      roll: Number.isFinite(p.roll) ? p.roll : (feat ? feat[15] : 0),
      scale: Number.isFinite(p.scale)
        ? p.scale
        : Number.isFinite(p.fs)
          ? p.fs
          : Number.isFinite(p.distance)
            ? p.distance
            : (feat ? feat[18] : 0),
    };
  }
  if (feat && feat.length >= 19) {
    return { yaw: feat[13], pitch: feat[14], roll: feat[15], scale: feat[18] };
  }
  return null;
}

function readMae(err) {
  if (typeof err === "number" && Number.isFinite(err)) return err;
  if (err && typeof err === "object") {
    if (Number.isFinite(err.mae)) return err.mae;
    if (Number.isFinite(err.error)) return err.error;
    if (Number.isFinite(err.rmse)) return err.rmse;
  }
  return null;
}

function readCoverageScore(cov) {
  if (!cov || typeof cov !== "object") return 0;
  if (Number.isFinite(cov.score)) {
    const s = cov.score;
    return Math.max(0, Math.min(100, Math.round(s <= 1 ? s * 100 : s)));
  }
  return 0;
}

function radToDeg(r) {
  return Math.round((r * 180) / Math.PI);
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function boot() {
  const calibrator = new GazeCalibrator();
  const filterX = new OneEuroFilter({ minCutoff: 1.0, beta: 0.008, dCutoff: 1.0 });
  const filterY = new OneEuroFilter({ minCutoff: 1.0, beta: 0.008, dCutoff: 1.0 });

  let stage = 1; // 1 = setup, 2 = cal overlay, 3 = live test arena
  let modelReady = false;
  let trackerReady = false;
  let cameraReady = false;
  let landmarker = null;
  let stream = null;
  let rafId = 0;
  let pollTimer = 0;
  let saveTimer = 0;
  let toastTimer = 0;
  let resetArmTimer = 0;
  let resetArmed = false;
  let lastVideoTime = -1;
  let destroyed = false;

  // Live face/gaze state
  let faceDetected = false;
  let eyesVisible = false;
  let lastFeatures = null;
  let lastFeatureAt = 0;
  let lastPose = null;
  let gazedCardEl = null;
  let frozenCardEl = null;

  // Calibration state
  let cal = null;
  let backupProfile = null;

  // Voice state
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let voiceActive = false;
  let voiceRun = 0;
  let recognition = null;
  let recorder = null;
  let micStream = null;
  let altVHeld = false;

  // DOM refs
  const video = $("webcam");
  const camPlaceholder = $("camPlaceholder");
  const camPlaceholderText = $("camPlaceholderText");
  const camBadgeDot = $("camBadgeDot");
  const camBadgeText = $("camBadgeText");
  const camRetryBtn = $("camRetryBtn");

  const progressFill = $("modelFill");
  const modelStatusText = $("modelStatusText");
  const modelPctText = $("modelPctText");
  const modelErrBox = $("modelErrBox");
  const modelErrText = $("modelErrText");
  const modelRetryBtn = $("modelRetryBtn");

  const valFace = $("valFace");
  const valEyes = $("valEyes");
  const valProfile = $("valProfile");
  const yawText = $("yawText");
  const pitchText = $("pitchText");
  const distText = $("distText");
  const yawMarker = $("yawMarker");
  const pitchMarker = $("pitchMarker");
  const distMarker = $("distMarker");

  const startBtn = $("startBtn");
  const goTestBtn = $("goTestBtn");
  const setupHint = $("setupHint");

  const calOverlay = $("cal");
  const calProgressBar = $("calProgressBar");
  const calPhaseLabel = $("calPhaseLabel");
  const calCountLabel = $("calCountLabel");
  const calHintText = $("calHintText");
  const calArcsLegend = $("calArcsLegend");
  const calCancelBtn = $("calCancelBtn");
  const calTarget = $("calTarget");
  const calDot = $("calDot");
  const pursuitArc = $("pursuitArc");
  const arcLeft = $("arcLeft");
  const arcRight = $("arcRight");
  const arcVertical = $("arcVertical");
  const arcDepth = $("arcDepth");
  const chipLeft = $("chipLeft");
  const chipRight = $("chipRight");
  const chipVertical = $("chipVertical");
  const chipDepth = $("chipDepth");

  const gazeDot = $("gazeDot");
  const confirmRing = $("confirmRing");
  const metricAccVal = $("metricAccVal");
  const metricFreedomVal = $("metricFreedomVal");
  const metricSamplesVal = $("metricSamplesVal");
  const metricHeadVal = $("metricHeadVal");
  const metricHeadSub = $("metricHeadSub");
  const testCards = [...document.querySelectorAll(".test-card")];
  const toastEl = $("arenaToast");

  const micBtn = $("micBtn");
  const voiceStatus = $("voiceStatus");
  const vpTarget = $("vpTarget");
  const vpSpeech = $("vpSpeech");

  const trainHeadBtn = $("trainHeadBtn");
  const redoBtn = $("redoBtn");
  const resetBtn = $("resetBtn");

  function showToast(msg, ms = 2200) {
    clearTimeout(toastTimer);
    toastEl.textContent = msg;
    if (ms > 0) {
      toastTimer = setTimeout(() => {
        if (toastEl.textContent === msg) toastEl.textContent = "";
      }, ms);
    }
  }

  function setStage(next) {
    stage = next;
    $("stage1").hidden = next !== 1;
    $("stage3").hidden = next !== 3;
    calOverlay.hidden = next !== 2;

    const s1 = $("step1"), s2 = $("step2"), s3 = $("step3");
    s1.className = "step" + (next === 1 ? " active" : " done");
    s2.className = "step" + (next === 2 ? " active" : next === 3 ? " done" : "");
    s3.className = "step" + (next === 3 ? " active" : "");

    if (next !== 3) {
      gazeDot.hidden = true;
      clearGazedHighlight();
      if (voiceActive) stopVoice();
    } else {
      filterX.reset();
      filterY.reset();
      updateMetrics();
    }
    updateSetupButtons();
  }

  function formatAccuracyPx() {
    if (!calibrator.isReady() || typeof calibrator.evaluateError !== "function") return null;
    try {
      const mae = readMae(calibrator.evaluateError());
      if (mae === null) return null;
      return Math.max(1, Math.round(mae * Math.hypot(innerWidth, innerHeight)));
    } catch {
      return null;
    }
  }

  function updateProfilePill() {
    if (!calibrator.isReady()) {
      valProfile.textContent = T.profileNone;
      valProfile.className = "pill-val";
      goTestBtn.hidden = true;
      return;
    }
    const n = calibrator.sampleCount();
    const px = formatAccuracyPx();
    valProfile.textContent = px !== null
      ? fmt(T.profileReadyAcc, { n, px })
      : fmt(T.profileReady, { n });
    valProfile.className = "pill-val ok";
    goTestBtn.hidden = false;
  }

  function updateSetupButtons() {
    const ready = modelReady && trackerReady && cameraReady;
    startBtn.disabled = !ready;
    goTestBtn.disabled = !ready || !calibrator.isReady();
    if (!ready) {
      setupHint.textContent = T.hintPrepare;
    } else if (!faceDetected) {
      setupHint.textContent = T.hintFaceFirst;
    } else {
      setupHint.textContent = "";
    }
  }

  function updateMetrics() {
    const px = formatAccuracyPx();
    metricAccVal.textContent = px !== null ? fmt(T.metricAccVal, { px }) : "—";
    let freedom = 0;
    if (typeof calibrator.headCoverage === "function") {
      try { freedom = readCoverageScore(calibrator.headCoverage()); } catch {}
    }
    metricFreedomVal.textContent = freedom + "%";
    metricSamplesVal.textContent = String(calibrator.sampleCount());
  }

  function updatePoseUI(pose, detected) {
    if (!detected || !pose) {
      yawText.textContent = "—";
      pitchText.textContent = "—";
      distText.textContent = "—";
      yawMarker.style.left = "50%";
      pitchMarker.style.left = "50%";
      distMarker.style.width = "0%";
      if (stage === 3) {
        metricHeadVal.textContent = "—";
        metricHeadSub.textContent = T.gazePaused;
      }
      return;
    }
    const yawDeg = radToDeg(pose.yaw);
    const pitchDeg = radToDeg(pose.pitch);
    const distPct = clamp(Math.round(((pose.scale - 0.06) / 0.22) * 100), 5, 100);
    yawText.textContent = (yawDeg > 0 ? "+" : "") + yawDeg + "°";
    pitchText.textContent = (pitchDeg > 0 ? "+" : "") + pitchDeg + "°";
    distText.textContent = distPct + "%";
    yawMarker.style.left = clamp(50 + (yawDeg / 35) * 45, 5, 95) + "%";
    pitchMarker.style.left = clamp(50 + (pitchDeg / 25) * 45, 5, 95) + "%";
    distMarker.style.width = distPct + "%";
    if (stage === 3) {
      metricHeadVal.textContent =
        (yawDeg > 0 ? "+" : "") + yawDeg + "° / " + (pitchDeg > 0 ? "+" : "") + pitchDeg + "°";
      metricHeadSub.textContent = T.headEncourage;
    }
  }

  function updateLivePills() {
    valFace.textContent = faceDetected ? T.pillFaceOk : T.pillFaceMiss;
    valFace.className = "pill-val " + (faceDetected ? "ok" : "warn");
    valEyes.textContent = eyesVisible ? T.pillEyesOk : T.pillEyesBlink;
    valEyes.className = "pill-val " + (eyesVisible ? "ok" : "warn");
    camBadgeDot.className = "dot-ind " + (faceDetected ? "ok" : cameraReady ? "warn" : "");
    camBadgeText.textContent = !cameraReady
      ? T.camWaiting
      : faceDetected
        ? T.pillFaceOk
        : T.pillFaceMiss;
    updateSetupButtons();
  }

  // Profile persistence
  async function loadProfile() {
    try {
      const res = await fetch(PROFILE_URL, { headers: authHeaders(), cache: "no-store" });
      if (!res.ok || res.status === 204) return;
      const data = await res.json().catch(() => null);
      const profile = data && data.profile && typeof data.profile === "object" ? data.profile : data;
      if (profile && calibrator.load(profile) && calibrator.isReady()) {
        updateProfilePill();
        updateMetrics();
      }
    } catch {}
  }

  async function saveProfileNow() {
    try {
      const res = await fetch(PROFILE_URL, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(calibrator.serialize()),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  function scheduleSave() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = 0;
      if (!destroyed && calibrator.isReady()) saveProfileNow();
    }, SAVE_THROTTLE_MS);
  }

  async function deleteProfile() {
    try {
      await fetch(PROFILE_URL, { method: "DELETE", headers: authHeaders() });
    } catch {}
  }

  // Model download & tracker init
  async function ensureModel() {
    clearTimeout(pollTimer);
    modelErrBox.hidden = true;
    progressFill.className = "progress-fill";
    modelStatusText.textContent = T.modelChecking;
    modelPctText.textContent = "";

    try {
      const readStatus = async () => {
        const res = await fetch(STATUS_URL, { headers: authHeaders(), cache: "no-store" });
        if (!res.ok) throw new Error(res.statusText || String(res.status));
        return res.json();
      };
      let st = await readStatus();
      if (!st.ready) {
        let setupErr = null;
        fetch(SETUP_URL, { method: "POST", headers: authHeaders() })
          .then((res) => {
            if (!res.ok) setupErr = new Error(res.statusText || String(res.status));
          })
          .catch((err) => { setupErr = err; });

        while (!st.ready) {
          if (destroyed) return;
          if (setupErr) throw setupErr;
          if (st.error) throw new Error(st.error);
          const pct = Math.max(0, Math.min(99, Math.round(st.progress || 0)));
          modelStatusText.textContent = fmt(T.modelDownloading, { pct });
          modelPctText.textContent = pct + "%";
          progressFill.style.width = pct + "%";
          await new Promise((r) => { pollTimer = setTimeout(r, POLL_MS); });
          if (destroyed) return;
          st = await readStatus();
        }
      }
      modelReady = true;
      progressFill.style.width = "100%";
      progressFill.className = "progress-fill ok";
      modelPctText.textContent = "100%";
      modelStatusText.textContent = T.camLoadingModel;
      await initLandmarker();
      if (destroyed) return;
      trackerReady = true;
      modelStatusText.textContent = T.modelReady;
      updateSetupButtons();
      startLoop();
    } catch (err) {
      if (destroyed) return;
      modelReady = false;
      trackerReady = false;
      progressFill.className = "progress-fill bad";
      modelStatusText.textContent = T.modelError;
      modelErrText.textContent = String(err?.message || err);
      modelErrBox.hidden = false;
      updateSetupButtons();
    }
  }

  async function initLandmarker() {
    if (landmarker) return landmarker;
    const vision = await import(/* @vite-ignore */ BUNDLE_URL);
    const { FilesetResolver, FaceLandmarker } = vision;
    const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    });
    try {
      landmarker = await FaceLandmarker.createFromOptions(fileset, opts("GPU"));
    } catch {
      landmarker = await FaceLandmarker.createFromOptions(fileset, opts("CPU"));
    }
    return landmarker;
  }

  // Webcam init
  async function startCamera() {
    camRetryBtn.hidden = true;
    camPlaceholder.hidden = false;
    camPlaceholderText.textContent = T.camWaiting;
    camBadgeText.textContent = T.camWaiting;

    try {
      stopCamera();
      const s = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: "user",
        },
        audio: false,
      });
      if (destroyed) {
        for (const tr of s.getTracks()) tr.stop();
        return;
      }
      stream = s;
      video.srcObject = s;
      await video.play().catch(() => {});
      cameraReady = true;
      camPlaceholder.hidden = true;
      camBadgeDot.className = "dot-ind warn";
      camBadgeText.textContent = T.camReady;
      updateSetupButtons();
      startLoop();
    } catch (err) {
      if (destroyed) return;
      cameraReady = false;
      const name = err?.name || "";
      camPlaceholderText.textContent =
        name === "NotAllowedError" || name === "PermissionDeniedError"
          ? T.camDenied
          : name === "NotFoundError" || name === "DevicesNotFoundError"
            ? T.camUnavailable
            : T.camError + ": " + (err?.message || name);
      camBadgeDot.className = "dot-ind bad";
      camBadgeText.textContent = T.camError;
      camRetryBtn.hidden = false;
      updateSetupButtons();
    }
  }

  function stopCamera() {
    if (stream) {
      for (const tr of stream.getTracks()) tr.stop();
      stream = null;
    }
    if (video) video.srcObject = null;
    cameraReady = false;
  }

  // Main rAF tracking loop
  function startLoop() {
    if (rafId || destroyed || !cameraReady || !trackerReady) return;
    lastVideoTime = -1;
    const tick = (now) => {
      if (destroyed || !cameraReady || !trackerReady) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(tick);
      if (!video || video.readyState < 2 || video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;

      let res;
      try {
        res = landmarker.detectForVideo(video, now);
      } catch {
        return;
      }
      const landmarks = res?.faceLandmarks?.[0];
      if (!landmarks) {
        faceDetected = false;
        eyesVisible = false;
        lastPose = null;
        if (stage === 1) {
          updateLivePills();
          updatePoseUI(null, false);
        } else if (stage === 3) {
          gazeDot.hidden = true;
          updatePoseUI(null, false);
        }
        return;
      }

      faceDetected = true;
      const matrix = res.facialTransformationMatrixes?.[0]?.data || null;
      const blendshapes = res.faceBlendshapes?.[0]?.categories || null;
      const feat = extractGazeFeatures(landmarks, matrix, blendshapes);
      const pose = getPose(feat, landmarks, matrix);
      eyesVisible = Boolean(feat);
      lastPose = pose;

      if (feat) {
        lastFeatures = feat;
        lastFeatureAt = now;
      }

      if (stage === 1) {
        updateLivePills();
        updatePoseUI(pose, true);
      } else if (stage === 2 && cal) {
        tickCalibration(now, feat, pose);
      } else if (stage === 3) {
        updatePoseUI(pose, true);
        if (feat && calibrator.isReady()) {
          const pred = calibrator.predict(feat);
          if (pred) {
            const tSec = now / 1000;
            const sx = clamp(filterX.filter(pred.x, tSec), 0, 1) * innerWidth;
            const sy = clamp(filterY.filter(pred.y, tSec), 0, 1) * innerHeight;
            gazeDot.hidden = false;
            gazeDot.style.transform = "translate3d(" + sx.toFixed(1) + "px," + sy.toFixed(1) + "px,0)";
            updateGazedCard(sx, sy);
          }
        }
      }
    };
    rafId = requestAnimationFrame(tick);
  }

  // Stage 2 — 2-Phase Calibration
  function setTargetPos(px, py) {
    const x = px * innerWidth;
    const y = py * innerHeight;
    calTarget.style.transform = "translate3d(" + (x - innerWidth / 2).toFixed(1) + "px," + (y - innerHeight / 2).toFixed(1) + "px,0)";
  }

  function setRingVisibility(isPhaseB) {
    arcLeft.style.display = isPhaseB ? "" : "none";
    arcRight.style.display = isPhaseB ? "" : "none";
    arcVertical.style.display = isPhaseB ? "" : "none";
    arcDepth.style.display = isPhaseB ? "" : "none";
    pursuitArc.hidden = isPhaseB;
    calArcsLegend.hidden = !isPhaseB;
  }

  function resetArcs() {
    for (const el of [arcLeft, arcRight, arcVertical, arcDepth, chipLeft, chipRight, chipVertical, chipDepth]) {
      el.classList.remove("done");
    }
  }

  function updateCalHeader() {
    if (!cal) return;
    if (cal.phase === "A") {
      const total = PHASE_A_POINTS.length;
      calPhaseLabel.textContent = T.phaseATitle;
      calCountLabel.textContent = fmt(T.phaseAPoint, { i: cal.index + 1, n: total });
      calHintText.textContent = T.phaseAHint;
      calProgressBar.style.width = Math.round(((cal.index) / (total + PHASE_B_POINTS.length)) * 100) + "%";
    } else {
      const total = PHASE_B_POINTS.length;
      calPhaseLabel.textContent = cal.headOnly ? T.phaseBOnlyTitle : T.phaseBTitle;
      calCountLabel.textContent = fmt(T.phaseBPoint, { i: cal.index + 1, n: total });
      calHintText.textContent = T.phaseBHint;
      const doneSteps = cal.headOnly ? cal.index : PHASE_A_POINTS.length + cal.index;
      const allSteps = cal.headOnly ? total : PHASE_A_POINTS.length + total;
      calProgressBar.style.width = Math.round((doneSteps / allSteps) * 100) + "%";
    }
  }

  function startCalibration({ headOnly = false, returnStage = 1 } = {}) {
    if (!cameraReady || !trackerReady) return;
    backupProfile = calibrator.isReady() ? calibrator.serialize() : null;
    if (!headOnly) {
      calibrator.reset();
    }
    const startPhase = headOnly ? "B" : "A";
    const [sx, sy] = startPhase === "A" ? PHASE_A_POINTS[0] : PHASE_B_POINTS[0];
    cal = {
      headOnly,
      returnStage,
      phase: startPhase,
      index: 0,
      curX: sx,
      curY: sy,
      targetX: sx,
      targetY: sy,
      enteredAt: performance.now(),
      samples: 0,
      lastSampleAt: 0,
      lastSamplePose: null,
      basePose: null,
      cov: { left: false, right: false, vertical: false, depth: false },
      advancing: false,
      saving: false,
    };
    calDot.className = "cal-dot pulse";
    pursuitArc.style.strokeDashoffset = "100";
    resetArcs();
    setRingVisibility(startPhase === "B");
    setTargetPos(sx, sy);
    updateCalHeader();
    setStage(2);
  }

  function cancelCalibration() {
    if (!cal) return;
    const ret = cal.returnStage;
    cal = null;
    if (backupProfile) {
      calibrator.load(backupProfile);
      backupProfile = null;
    } else {
      calibrator.reset();
    }
    updateProfilePill();
    setStage(ret === 3 && calibrator.isReady() ? 3 : 1);
  }

  function advanceCalPoint(now) {
    if (!cal || cal.advancing || cal.saving) return;
    cal.advancing = true;

    if (cal.phase === "A") {
      if (cal.index + 1 < PHASE_A_POINTS.length) {
        cal.index++;
        const [nx, ny] = PHASE_A_POINTS[cal.index];
        cal.targetX = nx;
        cal.targetY = ny;
        cal.enteredAt = now;
        cal.samples = 0;
        cal.lastSampleAt = 0;
        pursuitArc.style.strokeDashoffset = "100";
        updateCalHeader();
        cal.advancing = false;
        return;
      }
      // Transition to Phase B
      cal.phase = "B";
      cal.index = 0;
      const [bx, by] = PHASE_B_POINTS[0];
      cal.targetX = bx;
      cal.targetY = by;
      cal.enteredAt = now;
      cal.samples = 0;
      cal.lastSampleAt = 0;
      cal.lastSamplePose = null;
      cal.basePose = null;
      cal.cov = { left: false, right: false, vertical: false, depth: false };
      resetArcs();
      setRingVisibility(true);
      updateCalHeader();
      cal.advancing = false;
      return;
    }

    // Phase B
    if (cal.index + 1 < PHASE_B_POINTS.length) {
      cal.index++;
      const [bx, by] = PHASE_B_POINTS[cal.index];
      cal.targetX = bx;
      cal.targetY = by;
      cal.enteredAt = now;
      cal.samples = 0;
      cal.lastSampleAt = 0;
      cal.lastSamplePose = null;
      cal.basePose = null;
      cal.cov = { left: false, right: false, vertical: false, depth: false };
      resetArcs();
      updateCalHeader();
      cal.advancing = false;
      return;
    }

    finishCalibration();
  }

  async function finishCalibration() {
    if (!cal || cal.saving) return;
    cal.saving = true;
    calProgressBar.style.width = "100%";
    calDot.className = "cal-dot saving";
    calHintText.textContent = T.calSaving;

    const ok = calibrator.fit();
    if (!ok) {
      if (backupProfile) calibrator.load(backupProfile);
      backupProfile = null;
      cal = null;
      setStage(1);
      showToast(T.calSaveError);
      return;
    }

    backupProfile = null;
    const saved = await saveProfileNow();
    if (destroyed) return;
    cal = null;
    updateProfilePill();
    setStage(3);
    if (!saved) showToast(T.calSaveError, 3200);
  }

  function tickCalibration(now, feat, pose) {
    if (!cal || cal.saving) return;

    // Smoothly glide dot toward current target
    const lerp = cal.phase === "A" ? 0.14 : 0.18;
    cal.curX += (cal.targetX - cal.curX) * lerp;
    cal.curY += (cal.targetY - cal.curY) * lerp;
    setTargetPos(cal.curX, cal.curY);

    const elapsed = now - cal.enteredAt;

    if (cal.phase === "A") {
      if (elapsed >= SETTLE_MS && feat && cal.samples < MAX_ANCHOR_SAMPLES && now - cal.lastSampleAt >= 110) {
        calibrator.addAnchor(feat, cal.targetX, cal.targetY);
        cal.samples++;
        cal.lastSampleAt = now;
        const pct = Math.round((cal.samples / MAX_ANCHOR_SAMPLES) * 100);
        pursuitArc.style.strokeDashoffset = String(100 - pct);
      }
      if (elapsed >= SETTLE_MS + CHECKPOINT_HOLD_MS || (cal.samples >= MAX_ANCHOR_SAMPLES && elapsed >= SETTLE_MS + 350)) {
        advanceCalPoint(now);
      }
      return;
    }

    // Phase B — Free Head Movement (VOR)
    if (pose && !cal.basePose && elapsed >= 200) {
      cal.basePose = { ...pose };
    }

    if (pose && cal.basePose) {
      const dyaw = pose.yaw - cal.basePose.yaw;
      const dpitch = pose.pitch - cal.basePose.pitch;
      const dscale = cal.basePose.scale > 1e-4
        ? Math.abs(pose.scale - cal.basePose.scale) / cal.basePose.scale
        : 0;

      if (dyaw <= -0.085) { cal.cov.left = true; arcLeft.classList.add("done"); chipLeft.classList.add("done"); }
      if (dyaw >= 0.085)  { cal.cov.right = true; arcRight.classList.add("done"); chipRight.classList.add("done"); }
      if (Math.abs(dpitch) >= 0.055) { cal.cov.vertical = true; arcVertical.classList.add("done"); chipVertical.classList.add("done"); }
      if (dscale >= 0.075) { cal.cov.depth = true; arcDepth.classList.add("done"); chipDepth.classList.add("done"); }
    }

    if (feat && pose && cal.samples < MAX_HEAD_SAMPLES && elapsed >= 250) {
      const timeOk = now - cal.lastSampleAt >= 120;
      const poseDiff = cal.lastSamplePose
        ? Math.hypot(pose.yaw - cal.lastSamplePose.yaw, pose.pitch - cal.lastSamplePose.pitch) +
          (cal.lastSamplePose.scale > 1e-4
            ? Math.abs(pose.scale - cal.lastSamplePose.scale) / cal.lastSamplePose.scale
            : 0)
        : 1;
      if (timeOk && (poseDiff >= 0.025 || now - cal.lastSampleAt >= 360)) {
        if (typeof calibrator.addHeadSample === "function") {
          calibrator.addHeadSample(feat, cal.targetX, cal.targetY);
        } else {
          calibrator.addAnchor(feat, cal.targetX, cal.targetY);
        }
        cal.samples++;
        cal.lastSampleAt = now;
        cal.lastSamplePose = { ...pose };
      }
    }

    const allDone = cal.cov.left && cal.cov.right && cal.cov.vertical && cal.cov.depth;
    if ((allDone && cal.samples >= 8) || elapsed >= HEAD_ANCHOR_TIMEOUT_MS) {
      advanceCalPoint(now);
    }
  }

  // Stage 3 — Gaze Snapping & Click Refinement
  function clearGazedHighlight() {
    if (gazedCardEl) {
      gazedCardEl.classList.remove("gazed");
      gazedCardEl = null;
    }
  }

  function updateGazedCard(gx, gy) {
    let best = null;
    let bestDist = Infinity;
    for (const card of testCards) {
      const r = card.getBoundingClientRect();
      const dx = gx < r.left ? r.left - gx : gx > r.right ? gx - r.right : 0;
      const dy = gy < r.top ? r.top - gy : gy > r.bottom ? gy - r.bottom : 0;
      const d = Math.hypot(dx, dy);
      if (d < bestDist) {
        bestDist = d;
        best = card;
      }
    }
    const next = best && bestDist <= 64 ? best : null;
    if (next !== gazedCardEl) {
      if (gazedCardEl) gazedCardEl.classList.remove("gazed");
      gazedCardEl = next;
      if (gazedCardEl) gazedCardEl.classList.add("gazed");
    }
  }

  function flashConfirm(x, y) {
    confirmRing.style.left = x + "px";
    confirmRing.style.top = y + "px";
    confirmRing.classList.remove("flash");
    void confirmRing.offsetWidth;
    confirmRing.classList.add("flash");
  }

  for (const card of testCards) {
    card.addEventListener("click", (e) => {
      if (stage !== 3 || !calibrator.isReady()) return;
      const now = performance.now();
      if (!lastFeatures || now - lastFeatureAt > CLICK_MAX_AGE_MS) return;
      const nx = clamp(e.clientX / innerWidth, 0, 1);
      const ny = clamp(e.clientY / innerHeight, 0, 1);
      if (calibrator.addClick(lastFeatures, nx, ny) && calibrator.fit()) {
        scheduleSave();
        flashConfirm(e.clientX, e.clientY);
        updateMetrics();
        updateProfilePill();
        showToast(fmt(T.clickRefined, { n: calibrator.sampleCount() }));
      }
    });
  }

  // Stage 3 — Voice + Gaze Test
  function setVoiceStatus(text, cls = "") {
    voiceStatus.textContent = text;
    voiceStatus.className = "voice-status" + (cls ? " " + cls : "");
  }

  function setFrozenCard(card) {
    if (frozenCardEl) frozenCardEl.classList.remove("frozen");
    frozenCardEl = card;
    if (frozenCardEl) {
      frozenCardEl.classList.add("frozen");
      vpTarget.textContent = frozenCardEl.dataset.title || "—";
    } else {
      vpTarget.textContent = "—";
    }
  }

  function setSpeechPreview(text, muted = false) {
    vpSpeech.textContent = text;
    vpSpeech.className = "vp-speech" + (muted ? " muted" : "");
  }

  function releaseMicStream() {
    if (!micStream) return;
    for (const tr of micStream.getTracks()) tr.stop();
    micStream = null;
  }

  function startVoice() {
    if (voiceActive || stage !== 3) return;
    voiceActive = true;
    const run = ++voiceRun;
    micBtn.classList.add("listening");
    micBtn.setAttribute("aria-pressed", "true");
    setFrozenCard(gazedCardEl || testCards[0] || null);
    setVoiceStatus(T.voiceListening, "live");
    setSpeechPreview("…", true);

    if (SpeechRecognition) {
      try {
        const rec = new SpeechRecognition();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = T.lang === "pt-BR" ? "pt-BR" : "en-US";
        recognition = rec;
        let finalText = "";
        rec.onresult = (ev) => {
          if (run !== voiceRun) return;
          let interim = "";
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const chunk = ev.results[i][0]?.transcript || "";
            if (ev.results[i].isFinal) finalText += (finalText ? " " : "") + chunk.trim();
            else interim += chunk;
          }
          const combined = (finalText + (interim ? " " + interim.trim() : "")).trim();
          if (combined) setSpeechPreview("\\u201C" + combined + "\\u201D", false);
        };
        rec.onerror = (ev) => {
          if (run !== voiceRun) return;
          const code = ev?.error || "";
          if (code === "not-allowed" || code === "service-not-allowed") {
            setVoiceStatus(T.voiceMicDenied, "bad");
          } else if (code !== "aborted" && code !== "no-speech") {
            setVoiceStatus(fmt(T.voiceMicError, { msg: code }), "bad");
          }
        };
        rec.onend = () => {
          if (run !== voiceRun) return;
          recognition = null;
          voiceActive = false;
          micBtn.classList.remove("listening");
          micBtn.setAttribute("aria-pressed", "false");
          if (finalText.trim()) {
            setSpeechPreview("\\u201C" + finalText.trim() + "\\u201D", false);
            setVoiceStatus(T.voiceReady);
          } else if (vpSpeech.textContent === "…") {
            setSpeechPreview(T.voiceEmptySpeech, true);
            setVoiceStatus(T.voiceReady);
          }
        };
        rec.start();
        return;
      } catch {}
    }

    // Fallback: MediaRecorder -> POST /__midas/transcribe
    (async () => {
      let media;
      try {
        media = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        if (run !== voiceRun) return;
        voiceActive = false;
        micBtn.classList.remove("listening");
        micBtn.setAttribute("aria-pressed", "false");
        const name = err?.name || "";
        setVoiceStatus(
          name === "NotAllowedError" || name === "PermissionDeniedError"
            ? T.voiceMicDenied
            : fmt(T.voiceMicError, { msg: err?.message || name }),
          "bad",
        );
        return;
      }
      if (run !== voiceRun || !voiceActive) {
        for (const tr of media.getTracks()) tr.stop();
        return;
      }
      micStream = media;
      const chunks = [];
      let rec;
      try {
        rec = new MediaRecorder(media);
      } catch (err) {
        releaseMicStream();
        voiceActive = false;
        micBtn.classList.remove("listening");
        micBtn.setAttribute("aria-pressed", "false");
        setVoiceStatus(fmt(T.voiceMicError, { msg: err?.message || "recorder" }), "bad");
        return;
      }
      recorder = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = async () => {
        const mime = rec.mimeType || "audio/webm";
        releaseMicStream();
        if (recorder === rec) recorder = null;
        if (run !== voiceRun) return;
        const blob = new Blob(chunks, { type: mime });
        if (!blob.size) {
          setSpeechPreview(T.voiceEmptySpeech, true);
          setVoiceStatus(T.voiceReady);
          return;
        }
        setVoiceStatus(T.voiceProcessing, "live");
        try {
          const res = await fetch(TRANSCRIBE_URL, {
            method: "POST",
            headers: authHeaders({
              "Content-Type": blob.type || "audio/webm",
              "X-Midas-Lang": T.lang === "pt-BR" ? "pt-BR" : "en-US",
            }),
            body: blob,
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || data.error) {
            setVoiceStatus(fmt(T.voiceMicError, { msg: data.error || res.status }), "bad");
            return;
          }
          const txt = typeof data.text === "string" ? data.text.trim() : "";
          if (txt) {
            setSpeechPreview("\\u201C" + txt + "\\u201D", false);
            setVoiceStatus(T.voiceReady);
          } else {
            setSpeechPreview(T.voiceEmptySpeech, true);
            setVoiceStatus(T.voiceReady);
          }
        } catch (err) {
          setVoiceStatus(fmt(T.voiceMicError, { msg: err?.message || "network" }), "bad");
        }
      };
      try {
        rec.start();
      } catch (err) {
        releaseMicStream();
        recorder = null;
        voiceActive = false;
        micBtn.classList.remove("listening");
        micBtn.setAttribute("aria-pressed", "false");
        setVoiceStatus(fmt(T.voiceMicError, { msg: err?.message || "start" }), "bad");
      }
    })();
  }

  function stopVoice() {
    if (!voiceActive && !recognition && !recorder) return;
    voiceActive = false;
    micBtn.classList.remove("listening");
    micBtn.setAttribute("aria-pressed", "false");
    if (recognition) {
      try { recognition.stop(); } catch {}
    } else if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); } catch {}
    } else {
      releaseMicStream();
      setVoiceStatus(T.voiceReady);
    }
  }

  // Event bindings
  modelRetryBtn.addEventListener("click", () => ensureModel());
  camRetryBtn.addEventListener("click", () => startCamera());

  startBtn.addEventListener("click", () => startCalibration({ headOnly: false, returnStage: 1 }));
  goTestBtn.addEventListener("click", () => {
    if (calibrator.isReady()) setStage(3);
  });

  calCancelBtn.addEventListener("click", () => cancelCalibration());
  calTarget.addEventListener("click", () => {
    if (stage === 2 && cal) advanceCalPoint(performance.now());
  });
  calTarget.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (stage === 2 && cal) advanceCalPoint(performance.now());
    }
  });

  trainHeadBtn.addEventListener("click", () => startCalibration({ headOnly: true, returnStage: 3 }));
  redoBtn.addEventListener("click", () => startCalibration({ headOnly: false, returnStage: 3 }));

  function disarmReset() {
    clearTimeout(resetArmTimer);
    resetArmed = false;
    resetBtn.textContent = T.btnReset;
    resetBtn.classList.remove("danger");
  }

  resetBtn.addEventListener("click", async () => {
    if (!resetArmed) {
      resetArmed = true;
      resetBtn.textContent = T.btnResetConfirm;
      resetBtn.classList.add("danger");
      clearTimeout(resetArmTimer);
      resetArmTimer = setTimeout(disarmReset, 5000);
      return;
    }
    disarmReset();
    clearTimeout(saveTimer);
    saveTimer = 0;
    await deleteProfile();
    calibrator.reset();
    updateProfilePill();
    updateMetrics();
    setStage(1);
    showToast(T.resetDone);
  });

  micBtn.addEventListener("click", () => {
    if (voiceActive) stopVoice();
    else startVoice();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (stage === 2) {
        e.preventDefault();
        cancelCalibration();
      } else if (resetArmed) {
        disarmReset();
      }
      return;
    }
    if (e.altKey && (e.key === "v" || e.key === "V") && !e.repeat && stage === 3) {
      e.preventDefault();
      altVHeld = true;
      startVoice();
    }
  });

  document.addEventListener("keyup", (e) => {
    if (altVHeld && (e.key === "v" || e.key === "V" || e.key === "Alt")) {
      altVHeld = false;
      stopVoice();
    }
  });

  window.addEventListener("pagehide", () => {
    destroyed = true;
    clearTimeout(pollTimer);
    clearTimeout(saveTimer);
    clearTimeout(toastTimer);
    clearTimeout(resetArmTimer);
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    stopVoice();
    releaseMicStream();
    stopCamera();
    try { landmarker?.close?.(); } catch {}
  });

  // Start everything cleanly in parallel
  loadProfile();
  ensureModel();
  startCamera();
  setStage(1);
  void HAS_APP;
}
`;

export function renderVisionPage({ hasApp = false, acceptLanguage = "" } = {}) {
  const t = /^pt\b/i.test(acceptLanguage) ? pt : en;
  const nonce = randomBytes(16).toString("base64");
  const backLink = hasApp
    ? `<a class="btn-link sm" href="/">${esc(t.backApp)}</a>`
    : "";
  const openAppLink = hasApp
    ? `<a class="btn-link" href="/">${esc(t.openApp)}</a>`
    : "";

  const cardsHtml = t.cards
    .map(
      (c, i) => `<article class="test-card" data-card-index="${i}" data-title="${esc(c.title)}">
  <div class="tc-head">
    <span class="tc-title">${esc(c.title)}</span>
    <span class="tc-badge">${esc(c.badge)}</span>
  </div>
  <div class="tc-metric">${esc(c.metric)}</div>
  <p class="tc-desc">${esc(c.desc)}</p>
  <div class="tc-foot">
    <button type="button" class="ghost sm">${esc(c.btn)}</button>
  </div>
</article>`,
    )
    .join("\n");

  const i18nJson = JSON.stringify(t).replace(/</g, "\\u003c");

  const html = `<!doctype html>
<html lang="${t.lang}" data-has-app="${hasApp ? "1" : "0"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(t.title)} · Midas</title>
<style nonce="${nonce}">${css}</style>
</head>
<body>
<main>
  <div class="top">
    <div class="brand-group">
      <span class="brand"><span class="emblem">${emblemSvg}</span>Midas</span>
      <span class="brand-pill">${esc(t.brandTag)}</span>
    </div>
    <div class="top-right">
      <nav class="steps" aria-label="Vision steps">
        <span id="step1" class="step active">${esc(t.stage1)}</span>
        <span id="step2" class="step">${esc(t.stage2)}</span>
        <span id="step3" class="step">${esc(t.stage3)}</span>
      </nav>
      ${backLink}
    </div>
  </div>

  <section id="authGate" class="state-card" hidden>
    <div class="state-icon">${eyeSvg}</div>
    <h1>${esc(t.noTokenTitle)}</h1>
    <p>${esc(t.noTokenBody)}</p>
    <span class="cmd-chip">${esc(t.noTokenHint)}</span>
  </section>

  <div id="studio" hidden>
    <section id="stage1">
      <header class="head">
        <h1>${esc(t.s1Title)}</h1>
        <p class="intro">${esc(t.s1Subtitle)}</p>
      </header>

      <div class="setup-grid">
        <div class="card cam-card">
          <div class="cam-frame">
            <video id="webcam" playsinline muted autoplay></video>
            <div id="camPlaceholder" class="cam-placeholder">
              ${eyeSvg}
              <span id="camPlaceholderText">${esc(t.camPlaceholder)}</span>
              <button id="camRetryBtn" type="button" class="ghost sm" hidden>${esc(t.retry)}</button>
            </div>
            <div class="cam-badge">
              <span id="camBadgeDot" class="dot-ind"></span>
              <span id="camBadgeText">${esc(t.camWaiting)}</span>
            </div>
          </div>
          <div class="cam-foot">
            <span>${esc(t.tipLight)}</span>
          </div>
        </div>

        <div class="card status-panel">
          <div class="progress-box">
            <div class="progress-head">
              <span id="modelStatusText">${esc(t.modelChecking)}</span>
              <span id="modelPctText" class="mono"></span>
            </div>
            <div class="progress-track">
              <div id="modelFill" class="progress-fill"></div>
            </div>
            <div id="modelErrBox" class="progress-err" hidden>
              <span id="modelErrText"></span>
              <button id="modelRetryBtn" type="button" class="ghost sm">${esc(t.retry)}</button>
            </div>
          </div>

          <div class="pills">
            <div class="pill-row">
              <span class="pill-label">${esc(t.pillFace)}</span>
              <span id="valFace" class="pill-val warn">${esc(t.pillFaceMiss)}</span>
            </div>
            <div class="pill-row">
              <span class="pill-label">${esc(t.pillEyes)}</span>
              <span id="valEyes" class="pill-val warn">${esc(t.pillEyesBlink)}</span>
            </div>
            <div class="pose-viz">
              <div class="pose-viz-head">
                <span>${esc(t.pillPose)}</span>
                <span class="mono">${esc(t.poseYaw)} / ${esc(t.posePitch)} / ${esc(t.poseDist)}</span>
              </div>
              <div class="pose-bars">
                <div class="pose-axis">
                  <div class="pose-axis-top"><span>${esc(t.poseYaw)}</span><span id="yawText">—</span></div>
                  <div class="axis-track"><div id="yawMarker" class="axis-marker"></div></div>
                </div>
                <div class="pose-axis">
                  <div class="pose-axis-top"><span>${esc(t.posePitch)}</span><span id="pitchText">—</span></div>
                  <div class="axis-track"><div id="pitchMarker" class="axis-marker"></div></div>
                </div>
                <div class="pose-axis">
                  <div class="pose-axis-top"><span>${esc(t.poseDist)}</span><span id="distText">—</span></div>
                  <div class="axis-track"><div id="distMarker" class="axis-marker dist"></div></div>
                </div>
              </div>
            </div>
            <div class="pill-row">
              <span class="pill-label">${esc(t.pillProfile)}</span>
              <span id="valProfile" class="pill-val">${esc(t.profileNone)}</span>
            </div>
          </div>

          <div class="setup-actions">
            <button id="startBtn" type="button" disabled>${esc(t.btnStart)}</button>
            <button id="goTestBtn" type="button" class="ghost" hidden>${esc(t.btnGoTest)}</button>
            <div id="setupHint" class="setup-hint">${esc(t.hintPrepare)}</div>
          </div>
        </div>
      </div>
    </section>

    <section id="stage3" hidden>
      <header class="head">
        <h1>${esc(t.s3Title)}</h1>
        <p class="intro">${esc(t.s3Subtitle)}</p>
      </header>

      <div class="metrics-strip">
        <div class="metric-box">
          <span class="metric-label">${esc(t.metricAcc)}</span>
          <span id="metricAccVal" class="metric-val">—</span>
        </div>
        <div class="metric-box">
          <span class="metric-label">${esc(t.metricFreedom)}</span>
          <span id="metricFreedomVal" class="metric-val">0%</span>
        </div>
        <div class="metric-box">
          <span class="metric-label">${esc(t.metricSamples)}</span>
          <span id="metricSamplesVal" class="metric-val">0</span>
        </div>
        <div class="metric-box">
          <span class="metric-label">${esc(t.metricHead)}</span>
          <span id="metricHeadVal" class="metric-val mono">—</span>
          <span id="metricHeadSub" class="metric-sub">${esc(t.headEncourage)}</span>
        </div>
      </div>

      <div class="arena-grid">
        ${cardsHtml}
      </div>

      <section class="card voice-card">
        <div class="voice-top">
          <div>
            <div class="voice-title">${esc(t.voiceTitle)}</div>
            <div class="voice-hint">${esc(t.voiceHint)}</div>
          </div>
          <div class="voice-controls">
            <span id="voiceStatus" class="voice-status">${esc(t.voiceReady)}</span>
            <button id="micBtn" type="button" class="ghost sm" aria-pressed="false">${micSvg}<span>${esc(t.voiceBtn)}</span></button>
          </div>
        </div>
        <div class="voice-preview">
          <div class="vp-row">
            <span>${esc(t.voiceContextLabel)}:</span>
            <span id="vpTarget" class="vp-target">—</span>
          </div>
          <div id="vpSpeech" class="vp-speech muted">${esc(t.voicePlaceholder)}</div>
        </div>
      </section>

      <div class="arena-actions">
        <div class="arena-actions-left">
          <button id="trainHeadBtn" type="button">${esc(t.btnTrainHead)}</button>
          <button id="redoBtn" type="button" class="ghost">${esc(t.btnRedo)}</button>
          <button id="resetBtn" type="button" class="ghost">${esc(t.btnReset)}</button>
          <span id="arenaToast" class="toast" role="status" aria-live="polite"></span>
        </div>
        ${openAppLink}
      </div>
    </section>
  </div>
</main>

<div id="cal" role="dialog" aria-modal="true" hidden>
  <div class="cal-progress-line"><div id="calProgressBar" class="cal-progress-bar"></div></div>
  <div class="cal-hud">
    <div class="cal-info">
      <div class="cal-badge">
        <span id="calPhaseLabel">${esc(t.phaseATitle)}</span>
        <span id="calCountLabel" class="cal-count"></span>
      </div>
      <p id="calHintText" class="cal-hint">${esc(t.phaseAHint)}</p>
      <div id="calArcsLegend" class="cal-arcs-legend" hidden>
        <span id="chipLeft" class="arc-chip">← ${esc(t.arcLeft)}</span>
        <span id="chipRight" class="arc-chip">→ ${esc(t.arcRight)}</span>
        <span id="chipVertical" class="arc-chip">↕ ${esc(t.arcVertical)}</span>
        <span id="chipDepth" class="arc-chip">⊕ ${esc(t.arcDepth)}</span>
      </div>
    </div>
    <div class="cal-cancel-wrap">
      <button id="calCancelBtn" type="button" class="ghost sm">${esc(t.calCancel)}</button>
    </div>
  </div>
  <div id="calTarget" role="button" tabindex="0" aria-label="${esc(t.calSkipHint)}">
    ${headRingSvg}
    <div id="calDot" class="cal-dot pulse"></div>
  </div>
  <div class="cal-footer">${esc(t.calSkipHint)}</div>
</div>

<div id="gazeDot" hidden aria-hidden="true"></div>
<div id="confirmRing" aria-hidden="true"></div>

<script id="midas-i18n" type="application/json" nonce="${nonce}">${i18nJson}</script>
<script type="module" nonce="${nonce}">${clientScript}</script>
</body>
</html>`;

  return { html, nonce };
}
