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
  stage2: "Training",
  stage3: "Live test",

  // Stage 1 — Ultra-clean Setup
  s1Title: "Quick eye setup",
  s1Subtitle:
    "Runs 100% locally in your browser. Nothing leaves your machine.",
  modelChecking: "Checking local model…",
  modelDownloading: "Downloading local model… {pct}%",
  modelError: "Could not download local model",
  retry: "Retry",
  camWaiting: "Starting webcam…",
  camReady: "Camera ready",
  camDenied: "Camera permission denied. Allow access and retry.",
  camUnavailable: "No camera found. Connect a webcam and retry.",
  camError: "Could not start webcam",
  camPlaceholder: "Allow webcam access to begin",
  statusModelLoading: "Preparing tracker…",
  statusFaceOk: "Face detected",
  statusFaceMiss: "Center your face",
  statusAntiGlareOn: "Anti-glare on",
  statusAntiGlareOff: "Anti-glare off",
  glassesLabel: "Anti-glare (glasses)",
  glassesOn: "On",
  glassesOff: "Off",
  eyePreviewLabel: "Eyes",
  btnStart: "Start (~15s)",
  btnStartPaired: "Pro: bare + glasses (~25s)",
  btnGoTest: "Go straight to test",
  pairedBareTitle: "Step 1 of 2 · Without glasses",
  pairedBareDesc:
    "Remove your glasses for 12 seconds so Midas learns your clean eye geometry.",
  pairedGlassesTitle: "Step 2 of 2 · Put glasses back on",
  pairedGlassesDesc:
    "Now put your glasses on. Midas adapts only the optical offset of your lenses (~10s).",
  pairedReady: "Ready",
  lensTag: "Lens",

  // Stage 2 — Continuous ~15s Flow
  pursuitPrompt: "Keep head still and move ONLY your eyes to each dot",
  headPrompt: "Keep eyes locked on the dot and gently move your head (so moving won't shift the pointer)",
  calCancel: "Cancel (Esc)",
  calSaving: "Saving…",
  calSaveError: "Could not capture enough clear frames. Try again with even light.",

  // Stage 3 — Clean Live Test Arena
  s3Title: "Live test",
  s3Subtitle:
    "Look around and click any card to keep refining in real time.",
  accVal: "±{px} px",
  accEmpty: "—",
  accTitle: "Estimated accuracy · Head coverage {cov}%",
  btnQuickTune: "Quick tune (5s)",
  btnRedo: "Redo",
  s3GlassesLabel: "Anti-glare",
  clickRefined: "Refined · ±{px} px",
  clickRefinedPlain: "Refined",
  voiceTitle: "Voice + Gaze test",
  voiceHint: "Hold Alt+V or click the mic while looking at any card.",
  voiceBtn: "Speak",
  voiceListening: "Listening…",
  voiceProcessing: "Transcribing…",
  voiceReady: "Ready",
  voiceContextLabel: "Context sent to agent",
  voiceEmptySpeech: "No speech detected. Try again.",
  voiceMicDenied: "Microphone permission denied.",
  voiceMicError: "Microphone error: {msg}",
  voicePlaceholder: "Your spoken request will appear here with the gazed card.",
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
  stage2: "Treino",
  stage3: "Teste livre",

  // Stage 1 — Ultra-clean Setup
  s1Title: "Configuração rápida",
  s1Subtitle:
    "Roda 100% no seu navegador. Nada sai da sua máquina.",
  modelChecking: "Verificando modelo local…",
  modelDownloading: "Baixando modelo local… {pct}%",
  modelError: "Não foi possível baixar o modelo local",
  retry: "Tentar de novo",
  camWaiting: "Iniciando webcam…",
  camReady: "Câmera pronta",
  camDenied: "Permissão de câmera negada. Libere o acesso e tente de novo.",
  camUnavailable: "Nenhuma câmera encontrada. Conecte uma webcam e tente de novo.",
  camError: "Não foi possível iniciar a webcam",
  camPlaceholder: "Permita o acesso à webcam para começar",
  statusModelLoading: "Preparando rastreador…",
  statusFaceOk: "Rosto detectado",
  statusFaceMiss: "Centralize seu rosto",
  statusAntiGlareOn: "Anti-reflexo ativo",
  statusAntiGlareOff: "Anti-reflexo desligado",
  glassesLabel: "Anti-reflexo (óculos)",
  glassesOn: "Ligado",
  glassesOff: "Desligado",
  eyePreviewLabel: "Olhos",
  btnStart: "Começar (~15s)",
  btnStartPaired: "Pro: sem + com óculos (~25s)",
  btnGoTest: "Ir direto ao teste",
  pairedBareTitle: "Passo 1 de 2 · Sem óculos",
  pairedBareDesc:
    "Tire os óculos por 12 segundos para o Midas aprender a geometria limpa do seu olho.",
  pairedGlassesTitle: "Passo 2 de 2 · Coloque os óculos",
  pairedGlassesDesc:
    "Agora coloque os óculos. O Midas ajusta só a distorção óptica das suas lentes (~10s).",
  pairedReady: "Pronto",
  lensTag: "Lente",

  // Stage 2 — Continuous ~15s Flow
  pursuitPrompt: "Cabeça parada: mexa SÓ os olhos pra cada bolinha",
  headPrompt: "Olhe fixo pra bolinha e mexa a cabeça devagar (pra não deslocar o ponteiro)",
  calCancel: "Cancelar (Esc)",
  calSaving: "Salvando…",
  calSaveError: "Não foi possível capturar quadros nítidos. Tente de novo com boa luz.",

  // Stage 3 — Clean Live Test Arena
  s3Title: "Teste livre",
  s3Subtitle:
    "Olhe ao redor e clique em qualquer card para refinar em tempo real.",
  accVal: "±{px} px",
  accEmpty: "—",
  accTitle: "Precisão estimada · Cobertura de cabeça {cov}%",
  btnQuickTune: "Ajuste rápido (5s)",
  btnRedo: "Refazer",
  s3GlassesLabel: "Anti-reflexo",
  clickRefined: "Refinado · ±{px} px",
  clickRefinedPlain: "Refinado",
  voiceTitle: "Voz + Olhar",
  voiceHint: "Segure Alt+V ou clique no microfone enquanto olha para um card.",
  voiceBtn: "Falar",
  voiceListening: "Ouvindo…",
  voiceProcessing: "Transcrevendo…",
  voiceReady: "Pronto",
  voiceContextLabel: "Contexto que iria pro agente",
  voiceEmptySpeech: "Nenhuma fala detectada. Tente de novo.",
  voiceMicDenied: "Permissão do microfone negada.",
  voiceMicError: "Erro no microfone: {msg}",
  voicePlaceholder: "Sua fala aparecerá aqui junto com o card que você olhava.",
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
const headRingSvg = `<svg id="headRing" class="head-ring" viewBox="0 0 120 120" width="120" height="120" aria-hidden="true" hidden>
  <circle class="ring-track" cx="60" cy="60" r="46"/>
  <circle id="headRingArc" class="ring-progress" cx="60" cy="60" r="46" pathLength="100"/>
</svg>`;

const css = `:root{
  color-scheme:light dark;
  --bg:#f8f8fa;
  --surface:#ffffff;
  --well:#f2f3f6;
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
  --shadow:0 1px 2px rgba(17,18,22,.04),0 10px 28px -12px rgba(17,18,22,.1);
}
@media (prefers-color-scheme:dark){
  :root{
    --bg:#0e0f12;
    --surface:#16171d;
    --well:#111217;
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
main{max-width:940px;margin:0 auto}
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
header.head{margin-bottom:18px}
header.head.center{text-align:center}
h1{font-size:22px;font-weight:650;letter-spacing:-.025em;line-height:1.25;margin:0 0 5px}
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
button:disabled{opacity:.48;cursor:not-allowed;box-shadow:none}
button.ghost,.btn-link{
  background:var(--surface);color:var(--fg);
  border-color:var(--line-strong);box-shadow:none;
}
button.ghost:hover:not(:disabled),.btn-link:hover{background:var(--well)}
button.quiet{
  background:transparent;color:var(--muted);
  border-color:transparent;box-shadow:none;
  min-height:32px;padding:4px 8px;font-size:12.5px;font-weight:500;
}
button.quiet:hover:not(:disabled){color:var(--fg);background:var(--well)}
button.quiet.danger,button.danger{
  background:var(--bad-bg);color:#ffffff;border-color:var(--bad-bg);
}
button.quiet.danger:hover:not(:disabled),button.danger:hover:not(:disabled){
  background:var(--bad-hover);border-color:var(--bad-hover);color:#ffffff;
}
button.lg{min-height:44px;padding:10px 22px;font-size:14.5px;border-radius:9px}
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

/* Stage 1 — Clean single-column setup */
.setup-shell{max-width:600px;margin:0 auto;display:flex;flex-direction:column;gap:14px}
.cam-card{overflow:hidden;padding:0}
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
.status-bar{
  padding:11px 14px;border-top:1px solid var(--line);
  display:flex;align-items:center;gap:9px;
  font-size:13px;font-weight:500;color:var(--fg);
}
.dot-ind{width:8px;height:8px;border-radius:999px;background:var(--muted);flex:none}
.dot-ind.ok{background:var(--ok)}
.dot-ind.warn{background:var(--warn)}
.dot-ind.bad{background:var(--bad)}

.progress-box{
  padding:11px 14px;border-radius:10px;
  background:var(--surface);border:1px solid var(--line);
  box-shadow:var(--shadow);
}
.progress-head{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  font-size:12.5px;font-weight:500;margin-bottom:7px;color:var(--fg);
}
.progress-track{
  height:5px;border-radius:999px;overflow:hidden;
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

.setup-bar{
  padding:10px 14px;border-top:1px solid var(--line);
  background:var(--well);
  display:flex;align-items:center;justify-content:space-between;
  flex-wrap:wrap;gap:10px 14px;
}
.toggle-btn{
  display:inline-flex;align-items:center;justify-content:space-between;gap:10px;
  padding:6px 12px;min-height:34px;
  background:var(--surface);color:var(--fg);
  border:1px solid var(--line);border-radius:999px;
  font-size:12.5px;font-weight:600;box-shadow:none;
}
.toggle-btn:hover:not(:disabled){border-color:var(--line-strong)}
.toggle-btn.on{
  background:var(--accent-soft);color:var(--accent-text);
  border-color:color-mix(in srgb,var(--accent) 32%,transparent);
}
.toggle-state{
  display:inline-flex;align-items:center;gap:6px;
  font-size:11.5px;font-weight:600;
}
.toggle-track{
  width:28px;height:16px;border-radius:999px;padding:2px;
  background:color-mix(in srgb,var(--fg) 18%,transparent);
  display:inline-flex;align-items:center;
  transition:background .15s ease;
}
.toggle-btn.on .toggle-track{background:var(--accent)}
.toggle-thumb{
  width:12px;height:12px;border-radius:999px;
  background:#ffffff;box-shadow:0 1px 2px rgba(0,0,0,.22);
  transition:transform .15s ease;
}
.toggle-btn.on .toggle-thumb{transform:translateX(12px)}

.eye-preview-wrap{
  display:inline-flex;align-items:center;gap:8px;
}
.eye-preview-label{font-size:11.5px;font-weight:500;color:var(--muted)}
#eyePreview{
  display:block;width:180px;height:56px;max-width:100%;
  border-radius:7px;border:1px solid var(--line-strong);
  background:#0e0f12;flex:none;
}

.setup-actions{
  display:flex;align-items:center;justify-content:center;
  flex-wrap:wrap;gap:10px;padding-top:2px;
}
.setup-toast{
  min-height:18px;text-align:center;font-size:12.5px;font-weight:500;color:var(--bad);
}

/* Stage 2 — Fullscreen Continuous Flow */
#cal{
  position:fixed;inset:0;z-index:50;
  background:var(--bg);
  user-select:none;overflow:hidden;
}
.cal-progress-line{
  position:absolute;top:0;left:0;right:0;height:3px;
  background:color-mix(in srgb,var(--fg) 8%,transparent);
}
.cal-progress-bar{
  height:100%;width:0%;background:var(--accent);
}
.cal-hud{
  position:relative;z-index:2;
  display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;
  padding:20px 24px 0;pointer-events:none;
}
.cal-prompt{
  grid-column:2;text-align:center;margin:0;
  font-size:17px;font-weight:600;letter-spacing:-.02em;color:var(--fg);
}
.cal-cancel-wrap{grid-column:3;justify-self:end;pointer-events:auto}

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
  stroke-width:4.5;fill:none;
}
.ring-progress{
  stroke:var(--accent);stroke-width:4.5;stroke-linecap:round;fill:none;
  transform:rotate(-90deg);transform-origin:60px 60px;
  stroke-dasharray:100;stroke-dashoffset:100;
}
.cal-dot{
  width:24px;height:24px;border-radius:999px;
  background:var(--accent);
  box-shadow:0 0 0 7px var(--accent-soft),0 0 26px color-mix(in srgb,var(--accent) 50%,transparent);
  transition:transform .16s ease,background .2s ease;
}
.cal-dot.pulse{animation:cal-pulse 1.5s ease-in-out infinite}
.cal-dot.saving{background:var(--ok);transform:scale(1.18)}
.cal-step-card{
  position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);
  width:min(420px,calc(100vw - 32px));padding:24px 22px;
  background:var(--surface);border:1px solid var(--line-strong);
  border-radius:14px;box-shadow:var(--shadow);text-align:center;z-index:5;
}
.cal-step-card h2{margin:0 0 8px;font-size:19px;font-weight:650;letter-spacing:-.02em}
.cal-step-card p{margin:0 0 18px;font-size:13.5px;color:var(--muted);line-height:1.5}
@keyframes cal-pulse{
  0%,100%{box-shadow:0 0 0 7px var(--accent-soft),0 0 20px color-mix(in srgb,var(--accent) 44%,transparent)}
  50%{box-shadow:0 0 0 12px var(--accent-soft),0 0 30px color-mix(in srgb,var(--accent) 58%,transparent)}
}

/* Stage 3 — Clean Live Test Arena */
.arena-toolbar{
  display:flex;align-items:center;justify-content:space-between;
  flex-wrap:wrap;gap:10px 12px;
  padding:10px 12px;margin-bottom:16px;
  background:var(--surface);border:1px solid var(--line);
  border-radius:12px;box-shadow:var(--shadow);
}
.arena-toolbar-left,.arena-toolbar-right{
  display:flex;align-items:center;flex-wrap:wrap;gap:8px;
}
.acc-pill{
  display:inline-flex;align-items:center;gap:6px;
  min-height:32px;padding:4px 12px;border-radius:999px;
  background:var(--ok-soft);border:1px solid var(--ok-line);
  font-size:12.5px;font-weight:650;color:var(--ok);
  font-variant-numeric:tabular-nums;
}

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
  padding:16px 18px;margin-bottom:14px;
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

/* Quiet footer row */
.arena-foot{
  display:flex;align-items:center;justify-content:space-between;
  flex-wrap:wrap;gap:8px 12px;padding:0 2px;
}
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
  .arena-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (max-width:540px){
  body{padding:16px 14px 48px}
  .arena-grid{grid-template-columns:1fr}
  .setup-bar{justify-content:center}
  .cal-hud{grid-template-columns:1fr;text-align:center;padding:16px 16px 0}
  .cal-prompt{grid-column:1;font-size:15.5px}
  .cal-cancel-wrap{grid-column:1;justify-self:center}
}
@media (prefers-reduced-motion:reduce){
  html{scroll-behavior:auto}
  .cal-dot.pulse,#confirmRing.flash{animation:none}
  button,.btn-link,.test-card,.progress-fill{transition:none}
}`;

const clientScript = `
import { GazeFramePreprocessor } from "/__midas/gaze/preprocess.js";
import {
  extractGazeFeatures,
  extractPoseInfo,
  GazeCalibrator,
  OneEuroFilter,
  trimAnchorBurst,
} from "/__midas/gaze/math.js";

const T = JSON.parse(document.getElementById("midas-i18n").textContent);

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
const SAVE_THROTTLE_MS = 1500;
const GLARE_CAPTURE_MAX = 0.40;

// Step A (~10s): 9-Point Stationary-Dwell Auto-Calibration (zero clicking, zero pursuit lag)
const DWELL_POINTS = [
  [0.50, 0.50],
  [0.08, 0.08],
  [0.50, 0.08],
  [0.92, 0.08],
  [0.92, 0.50],
  [0.92, 0.92],
  [0.50, 0.92],
  [0.08, 0.92],
  [0.08, 0.50],
];
const DWELL_GLIDE_MS = 300;
const DWELL_SETTLE_MS = 300;
const DWELL_HOLD_MS = 520;
const DWELL_SAMPLE_GAP_MS = 40;

// Step B (~6s): Natural Free Head Movement & slight lean at center
const HEAD_DURATION_MS = 6000;
const HEAD_MIN_MS = 5200;
const HEAD_MAX_MS = 7000;
const HEAD_MAX_SAMPLES = 70;
const HEAD_SAMPLE_GAP_MS = 75;
const HEAD_YAW_GOAL = 0.28;
const HEAD_PITCH_GOAL = 0.18;
const HEAD_SCALE_GOAL = 0.09;

const $ = (id) => document.getElementById(id);
const fmt = (tpl, vars = {}) =>
  String(tpl).replace(/\\{(\\w+)\\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ""));
const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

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
      scale: Number.isFinite(p.scale)
        ? p.scale
        : Number.isFinite(p.fs)
          ? p.fs
          : Number.isFinite(p.distance)
            ? p.distance
            : (feat ? feat[18] : 0),
    };
  }
  if (feat && feat.length >= 16) {
    return { yaw: feat[12], pitch: feat[13], scale: feat[15] };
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
    return clamp(Math.round(s <= 1 ? s * 100 : s), 0, 100);
  }
  return 0;
}

function easeInOut(t) {
  const c = clamp(t, 0, 1);
  return 0.5 - 0.5 * Math.cos(Math.PI * c);
}

function boot() {
  const calibrator = new GazeCalibrator();
  const preprocessor = new GazeFramePreprocessor();
  const filterX = new OneEuroFilter({ minCutoff: 1.2, beta: 0.04, dCutoff: 1.0 });
  const filterY = new OneEuroFilter({ minCutoff: 1.2, beta: 0.04, dCutoff: 1.0 });

  let stage = 1; // 1 = setup, 2 = training overlay, 3 = live test arena
  let modelReady = false;
  let trackerReady = false;
  let cameraReady = false;
  let glassesMode = true;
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
  let lastLandmarks = null;
  let lastGlareRatio = 0;
  let lastFeatures = null;
  let lastFeatureAt = 0;
  let gazedCardEl = null;
  let frozenCardEl = null;

  // Training state
  let cal = null;
  let backupProfile = null;
  let backupGlassesMode = null;
  let pairedPending = null;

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
  const camRetryBtn = $("camRetryBtn");
  const statusDot = $("statusDot");
  const statusLine = $("statusLine");

  const modelBox = $("modelBox");
  const modelFill = $("modelFill");
  const modelStatusText = $("modelStatusText");
  const modelPctText = $("modelPctText");
  const modelErrBox = $("modelErrBox");
  const modelErrText = $("modelErrText");
  const modelRetryBtn = $("modelRetryBtn");

  const glassesToggle = $("glassesToggle");
  const glassesState = $("glassesState");
  const eyePreviewWrap = $("eyePreviewWrap");
  const eyePreview = $("eyePreview");
  const s3GlassesToggle = $("s3GlassesToggle");
  const s3GlassesState = $("s3GlassesState");

  const startBtn = $("startBtn");
  const startPairedBtn = $("startPairedBtn");
  const goTestBtn = $("goTestBtn");
  const setupToast = $("setupToast");

  const calOverlay = $("cal");
  const calProgressBar = $("calProgressBar");
  const calPrompt = $("calPrompt");
  const calCancelBtn = $("calCancelBtn");
  const calTarget = $("calTarget");
  const calDot = $("calDot");
  const calStepCard = $("calStepCard");
  const calStepTitle = $("calStepTitle");
  const calStepDesc = $("calStepDesc");
  const calStepReadyBtn = $("calStepReadyBtn");
  const headRing = $("headRing");
  const headRingArc = $("headRingArc");

  const gazeDot = $("gazeDot");
  const confirmRing = $("confirmRing");
  const accPill = $("accPill");
  const quickTuneBtn = $("quickTuneBtn");
  const redoBtn = $("redoBtn");
  const resetBtn = $("resetBtn");
  const toastEl = $("arenaToast");
  const testCards = [...document.querySelectorAll(".test-card")];

  const micBtn = $("micBtn");
  const voiceStatus = $("voiceStatus");
  const vpTarget = $("vpTarget");
  const vpSpeech = $("vpSpeech");

  function showToast(msg, ms = 2400) {
    clearTimeout(toastTimer);
    toastEl.textContent = msg;
    if (stage === 1) setupToast.textContent = msg;
    if (ms > 0) {
      toastTimer = setTimeout(() => {
        if (toastEl.textContent === msg) toastEl.textContent = "";
        if (setupToast.textContent === msg) setupToast.textContent = "";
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
      setupToast.textContent = "";
      filterX.reset();
      filterY.reset();
      updateAccuracyPill();
    }
    updateSetupUI();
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

  function readHeadCoverage() {
    if (typeof calibrator.headCoverage !== "function") return 0;
    try { return readCoverageScore(calibrator.headCoverage()); } catch { return 0; }
  }

  function updateAccuracyPill() {
    const px = formatAccuracyPx();
    const cov = readHeadCoverage();
    const summary = calibrator.profileSummary?.();
    const base = px !== null ? fmt(T.accVal, { px }) : T.accEmpty;
    const adapted = Boolean(summary?.glassesAdaptedFromBare && glassesMode);
    accPill.textContent = adapted && px !== null ? base + " · " + T.lensTag : base;
    accPill.title = fmt(T.accTitle, { cov });
  }

  function updateSetupUI() {
    const ready = modelReady && trackerReady && cameraReady;
    startBtn.disabled = !ready;
    if (startPairedBtn) {
      startPairedBtn.hidden = !glassesMode;
      startPairedBtn.disabled = !ready;
    }
    goTestBtn.hidden = !calibrator.isReady();
    goTestBtn.disabled = !ready || !calibrator.isReady();

    let dotCls = "";
    const parts = [];
    if (!cameraReady) {
      parts.push(T.camWaiting);
    } else {
      parts.push(T.camReady);
      if (!trackerReady) {
        parts.push(T.statusModelLoading);
        dotCls = "warn";
      } else if (faceDetected) {
        parts.push(T.statusFaceOk);
        dotCls = "ok";
      } else {
        parts.push(T.statusFaceMiss);
        dotCls = "warn";
      }
    }
    parts.push(glassesMode ? T.statusAntiGlareOn : T.statusAntiGlareOff);
    statusDot.className = "dot-ind" + (dotCls ? " " + dotCls : "");
    statusLine.textContent = parts.join(" · ");
  }

  function syncGlassesUI() {
    const stateText = glassesMode ? T.glassesOn : T.glassesOff;
    for (const [btn, labelEl] of [
      [glassesToggle, glassesState],
      [s3GlassesToggle, s3GlassesState],
    ]) {
      btn.classList.toggle("on", glassesMode);
      btn.setAttribute("aria-pressed", glassesMode ? "true" : "false");
      labelEl.textContent = stateText;
    }
    eyePreviewWrap.hidden = !glassesMode;
    updateSetupUI();
  }

  async function toggleGlassesMode() {
    glassesMode = !glassesMode;
    calibrator.setSettings?.({ glassesMode });
    filterX.reset();
    filterY.reset();
    syncGlassesUI();
    updateAccuracyPill();
    if (calibrator.isReady()) {
      await saveProfileNow();
    }
  }

  // Profile persistence
  async function loadProfile() {
    try {
      const res = await fetch(PROFILE_URL, { headers: authHeaders(), cache: "no-store" });
      if (!res.ok || res.status === 204) return;
      const data = await res.json().catch(() => null);
      const profile = data && data.profile && typeof data.profile === "object" ? data.profile : data;
      if (!profile || typeof profile !== "object") return;
      const loaded = calibrator.load(profile);
      glassesMode = profile.settings?.glassesMode !== false;
      calibrator.setSettings?.({ glassesMode });
      syncGlassesUI();
      if (loaded && calibrator.isReady()) {
        updateAccuracyPill();
        updateSetupUI();
      }
    } catch {}
  }

  async function saveProfileNow() {
    try {
      calibrator.setSettings?.({ glassesMode });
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

  // Local model check & download
  async function ensureModel() {
    clearTimeout(pollTimer);
    modelErrBox.hidden = true;
    modelBox.hidden = false;
    modelFill.className = "progress-fill";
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
          const pct = clamp(Math.round(st.progress || 0), 0, 99);
          modelStatusText.textContent = fmt(T.modelDownloading, { pct });
          modelPctText.textContent = pct + "%";
          modelFill.style.width = pct + "%";
          await new Promise((r) => { pollTimer = setTimeout(r, POLL_MS); });
          if (destroyed) return;
          st = await readStatus();
        }
      }
      modelReady = true;
      modelFill.style.width = "100%";
      modelFill.className = "progress-fill ok";
      modelPctText.textContent = "100%";
      modelStatusText.textContent = T.statusModelLoading;
      await initLandmarker();
      if (destroyed) return;
      trackerReady = true;
      modelBox.hidden = true;
      updateSetupUI();
      startLoop();
    } catch (err) {
      if (destroyed) return;
      modelReady = false;
      trackerReady = false;
      modelBox.hidden = false;
      modelFill.className = "progress-fill bad";
      modelStatusText.textContent = T.modelError;
      modelErrText.textContent = String(err?.message || err);
      modelErrBox.hidden = false;
      updateSetupUI();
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
    updateSetupUI();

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
      updateSetupUI();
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
      camRetryBtn.hidden = false;
      statusDot.className = "dot-ind bad";
      statusLine.textContent = T.camError;
      updateSetupUI();
    }
  }

  function stopCamera() {
    if (stream) {
      for (const tr of stream.getTracks()) tr.stop();
      stream = null;
    }
    if (video) video.srcObject = null;
    cameraReady = false;
    lastLandmarks = null;
    lastGlareRatio = 0;
    try { preprocessor.reset(); } catch {}
  }

  // Main rAF loop (dot animates smoothly every frame; face tracking runs per new video frame)
  function startLoop() {
    if (rafId || destroyed || !cameraReady || !trackerReady) return;
    lastVideoTime = -1;
    const tick = (now) => {
      if (destroyed || !cameraReady || !trackerReady) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(tick);

      if (stage === 2 && cal) {
        tickCalVisuals(now);
      }

      if (!video || video.readyState < 2 || video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;

      const proc = preprocessor.process(video, lastLandmarks, { glassesMode });
      lastGlareRatio = Number.isFinite(proc?.glareRatio) ? proc.glareRatio : 0;
      if (stage === 1 && glassesMode && eyePreview) {
        try { preprocessor.drawEyePreview(eyePreview); } catch {}
      }

      let res;
      try {
        res = landmarker.detectForVideo(proc?.source || video, now);
      } catch {
        return;
      }
      const landmarks = res?.faceLandmarks?.[0] || null;
      lastLandmarks = landmarks;
      if (!landmarks) {
        faceDetected = false;
        if (stage === 1) updateSetupUI();
        else if (stage === 3) gazeDot.hidden = true;
        return;
      }

      faceDetected = true;
      const matrix = res.facialTransformationMatrixes?.[0]?.data || null;
      const blendshapes = res.faceBlendshapes?.[0]?.categories || null;
      const feat = extractGazeFeatures(landmarks, matrix, blendshapes, {
        glareLeft: proc?.glareLeft ?? 0,
        glareRight: proc?.glareRight ?? 0,
        eyeLeft: proc?.eyeLeft ?? null,
        eyeRight: proc?.eyeRight ?? null,
      });
      const pose = getPose(feat, landmarks, matrix);

      if (feat) {
        lastFeatures = feat;
        lastFeatureAt = now;
      }

      if (stage === 1) {
        updateSetupUI();
      } else if (stage === 2 && cal) {
        tickCalCapture(now, feat, pose);
      } else if (stage === 3 && feat && calibrator.isReady()) {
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
    };
    rafId = requestAnimationFrame(tick);
  }

  // Stage 2 — Continuous ~15s Flow (Step A: 10s pursuit, Step B: 5s natural head movement)
  function setTargetPos(px, py) {
    const x = px * innerWidth;
    const y = py * innerHeight;
    calTarget.style.transform =
      "translate3d(" + (x - innerWidth / 2).toFixed(1) + "px," + (y - innerHeight / 2).toFixed(1) + "px,0)";
  }

  function enterHeadStep(now) {
    if (!cal) return;
    cal.step = "B";
    cal.stepStart = now;
    cal.lastSampleAt = 0;
    cal.headSamples = 0;
    cal.minYaw = Infinity;
    cal.maxYaw = -Infinity;
    cal.minPitch = Infinity;
    cal.maxPitch = -Infinity;
    cal.minScale = Infinity;
    cal.maxScale = -Infinity;
    calPrompt.textContent = T.headPrompt;
    headRing.hidden = false;
    headRingArc.style.strokeDashoffset = "100";
    calDot.className = "cal-dot pulse";
  }

  function showPairedPrompt(phase, returnStage) {
    pairedPending = { phase, returnStage };
    cal = null;
    calTarget.hidden = true;
    calPrompt.textContent = "";
    calProgressBar.style.width = phase === "glasses" ? "50%" : "0%";
    calStepTitle.textContent =
      phase === "glasses" ? T.pairedGlassesTitle : T.pairedBareTitle;
    calStepDesc.textContent =
      phase === "glasses" ? T.pairedGlassesDesc : T.pairedBareDesc;
    calStepCard.hidden = false;
    setStage(2);
    setTimeout(() => calStepReadyBtn?.focus(), 40);
  }

  function startPairedTraining(returnStage = 1) {
    if (!cameraReady || !trackerReady) return;
    backupProfile = calibrator.isReady() ? calibrator.serialize() : null;
    backupGlassesMode = glassesMode;
    showPairedPrompt("bare", returnStage);
  }

  function beginPairedPhase() {
    if (!pairedPending) return;
    const { phase, returnStage } = pairedPending;
    pairedPending = null;
    calStepCard.hidden = true;
    calTarget.hidden = false;
    const isGlasses = phase === "glasses";
    glassesMode = isGlasses;
    calibrator.setSettings?.({ glassesMode });
    syncGlassesUI();
    startTraining({
      headOnly: false,
      returnStage,
      pairedPhase: phase,
      keepBackup: true,
      dwellHoldMs: isGlasses ? 450 : 520,
      headMs: isGlasses ? 3800 : 5200,
    });
  }

  function startTraining({
    headOnly = false,
    returnStage = 1,
    pairedPhase = null,
    keepBackup = false,
    dwellHoldMs = DWELL_HOLD_MS,
    headMs = HEAD_DURATION_MS,
  } = {}) {
    if (!cameraReady || !trackerReady) return;
    if (!keepBackup) {
      backupProfile = calibrator.isReady() ? calibrator.serialize() : null;
      backupGlassesMode = glassesMode;
    }
    pairedPending = null;
    calStepCard.hidden = true;
    calTarget.hidden = false;
    if (!headOnly) {
      calibrator.reset(false);
    }
    calibrator.setSettings?.({ glassesMode });

    const now = performance.now();
    cal = {
      headOnly,
      returnStage,
      pairedPhase,
      dwellHoldMs,
      dwellStepMs: DWELL_GLIDE_MS + DWELL_SETTLE_MS + dwellHoldMs,
      pointIdx: 0,
      pointStart: now,
      fromX: 0.5,
      fromY: 0.5,
      burst: [],
      headMs,
      step: headOnly ? "B" : "A",
      stepStart: now,
      curX: 0.5,
      curY: 0.5,
      lastSampleAt: 0,
      headSamples: 0,
      minYaw: Infinity,
      maxYaw: -Infinity,
      minPitch: Infinity,
      maxPitch: -Infinity,
      minScale: Infinity,
      maxScale: -Infinity,
      saving: false,
    };

    calDot.className = "cal-dot pulse";
    calProgressBar.style.width = "0%";
    headRingArc.style.strokeDashoffset = "100";
    headRing.hidden = !headOnly;
    calPrompt.textContent = headOnly ? T.headPrompt : T.pursuitPrompt;
    setTargetPos(0.5, 0.5);
    setStage(2);
  }

  function cancelTraining() {
    if (!cal && !pairedPending) return;
    const ret = cal?.returnStage ?? pairedPending?.returnStage ?? 1;
    cal = null;
    pairedPending = null;
    calStepCard.hidden = true;
    calTarget.hidden = false;
    if (backupGlassesMode !== null) {
      glassesMode = backupGlassesMode;
      backupGlassesMode = null;
    }
    if (backupProfile) {
      calibrator.load(backupProfile);
      backupProfile = null;
    } else {
      calibrator.reset(false);
    }
    calibrator.setSettings?.({ glassesMode });
    syncGlassesUI();
    updateAccuracyPill();
    updateSetupUI();
    setStage(ret === 3 && calibrator.isReady() ? 3 : 1);
  }

  function computeHeadProgress(elapsed) {
    const dur = cal?.headMs || HEAD_DURATION_MS;
    const timeFrac = clamp(elapsed / dur, 0, 1);
    let motionFrac = 0;
    if (Number.isFinite(cal.minYaw) && cal.maxYaw >= cal.minYaw) {
      const yawFrac = clamp((cal.maxYaw - cal.minYaw) / HEAD_YAW_GOAL, 0, 1);
      const pitchFrac = clamp((cal.maxPitch - cal.minPitch) / HEAD_PITCH_GOAL, 0, 1);
      const scaleFrac = clamp((cal.maxScale - cal.minScale) / HEAD_SCALE_GOAL, 0, 1);
      motionFrac = (yawFrac + pitchFrac + scaleFrac) / 3;
    }
    return clamp(0.72 * timeFrac + 0.28 * motionFrac, 0, 1);
  }

  function commitDwellPoint() {
    if (!cal || !cal.burst.length) return;
    const pt = DWELL_POINTS[cal.pointIdx];
    const clean = trimAnchorBurst(cal.burst, 0.65);
    for (const f of clean) calibrator.addAnchor(f, pt[0], pt[1]);
    cal.burst = [];
  }

  function tickCalVisuals(now) {
    if (!cal || cal.saving) return;
    const elapsed = now - cal.stepStart;
    const aTotal = DWELL_POINTS.length * cal.dwellStepMs;
    const hDur = cal.headMs || HEAD_DURATION_MS;

    if (cal.step === "A") {
      const pt = DWELL_POINTS[cal.pointIdx];
      const ptElapsed = now - cal.pointStart;
      if (ptElapsed < DWELL_GLIDE_MS) {
        const g = easeInOut(ptElapsed / DWELL_GLIDE_MS);
        cal.curX = cal.fromX + (pt[0] - cal.fromX) * g;
        cal.curY = cal.fromY + (pt[1] - cal.fromY) * g;
        calDot.className = "cal-dot";
      } else {
        cal.curX = pt[0];
        cal.curY = pt[1];
        calDot.className = "cal-dot pulse";
      }
      setTargetPos(cal.curX, cal.curY);
      const doneMs = cal.pointIdx * cal.dwellStepMs + Math.min(ptElapsed, cal.dwellStepMs);
      const overall = (doneMs / (aTotal + hDur)) * 100;
      calProgressBar.style.width = clamp(overall, 0, 100).toFixed(2) + "%";

      if (ptElapsed >= cal.dwellStepMs) {
        commitDwellPoint();
        cal.fromX = pt[0];
        cal.fromY = pt[1];
        cal.pointIdx += 1;
        cal.pointStart = now;
        cal.lastSampleAt = 0;
        if (cal.pointIdx >= DWELL_POINTS.length) {
          enterHeadStep(now);
        }
      }
      return;
    }

    // Step B: dot rests smoothly at center with one circular SVG progress ring
    cal.curX += (0.5 - cal.curX) * 0.16;
    cal.curY += (0.5 - cal.curY) * 0.16;
    setTargetPos(cal.curX, cal.curY);

    const ringFrac = computeHeadProgress(elapsed);
    headRingArc.style.strokeDashoffset = (100 - ringFrac * 100).toFixed(2);
    const overall = cal.headOnly
      ? ringFrac * 100
      : ((aTotal + ringFrac * hDur) / (aTotal + hDur)) * 100;
    calProgressBar.style.width = clamp(overall, 0, 100).toFixed(2) + "%";

    if (
      (elapsed >= Math.max(2500, hDur - 500) && cal.headSamples >= 4) ||
      elapsed >= hDur + 1000
    ) {
      finishTraining();
    }
  }

  function tickCalCapture(now, feat, pose) {
    if (!cal || cal.saving) return;

    if (cal.step === "A") {
      const ptElapsed = now - cal.pointStart;
      if (
        feat &&
        ptElapsed >= DWELL_GLIDE_MS + DWELL_SETTLE_MS &&
        ptElapsed <= cal.dwellStepMs &&
        lastGlareRatio < GLARE_CAPTURE_MAX &&
        now - cal.lastSampleAt >= DWELL_SAMPLE_GAP_MS
      ) {
        cal.burst.push(feat);
        cal.lastSampleAt = now;
      }
      return;
    }

    if (pose) {
      if (pose.yaw < cal.minYaw) cal.minYaw = pose.yaw;
      if (pose.yaw > cal.maxYaw) cal.maxYaw = pose.yaw;
      if (pose.pitch < cal.minPitch) cal.minPitch = pose.pitch;
      if (pose.pitch > cal.maxPitch) cal.maxPitch = pose.pitch;
      if (pose.scale < cal.minScale) cal.minScale = pose.scale;
      if (pose.scale > cal.maxScale) cal.maxScale = pose.scale;
    }

    if (
      feat &&
      lastGlareRatio < GLARE_CAPTURE_MAX &&
      cal.headSamples < HEAD_MAX_SAMPLES &&
      now - cal.lastSampleAt >= HEAD_SAMPLE_GAP_MS
    ) {
      calibrator.addHeadSample(feat, 0.5, 0.5);
      cal.headSamples++;
      cal.lastSampleAt = now;
    }
  }

  async function finishTraining() {
    if (!cal || cal.saving) return;
    const ret = cal.returnStage;
    const phase = cal.pairedPhase;
    cal.saving = true;
    calProgressBar.style.width = "100%";
    headRingArc.style.strokeDashoffset = "0";
    calDot.className = "cal-dot saving";
    calPrompt.textContent = T.calSaving;

    calibrator.setSettings?.({ glassesMode });
    const ok = calibrator.fit();
    if (!ok) {
      if (backupGlassesMode !== null) {
        glassesMode = backupGlassesMode;
        backupGlassesMode = null;
      }
      if (backupProfile) calibrator.load(backupProfile);
      else calibrator.reset(false);
      backupProfile = null;
      cal = null;
      pairedPending = null;
      calStepCard.hidden = true;
      calTarget.hidden = false;
      syncGlassesUI();
      setStage(ret === 3 && calibrator.isReady() ? 3 : 1);
      showToast(T.calSaveError, 3400);
      return;
    }

    if (phase === "bare") {
      await saveProfileNow();
      if (destroyed) return;
      showPairedPrompt("glasses", ret);
      return;
    }

    // Evaluate fit quality & head coverage right after fitting
    try { calibrator.evaluateError(); } catch {}
    try { calibrator.headCoverage(); } catch {}

    backupProfile = null;
    backupGlassesMode = null;
    const saved = await saveProfileNow();
    if (destroyed) return;
    cal = null;
    pairedPending = null;
    updateAccuracyPill();
    updateSetupUI();
    setStage(3);
    if (!saved) showToast(T.calSaveError, 3200);
  }

  // Stage 3 — Gaze highlight & click refinement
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
        updateAccuracyPill();
        const px = formatAccuracyPx();
        showToast(px !== null ? fmt(T.clickRefined, { px }) : T.clickRefinedPlain);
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
  glassesToggle.addEventListener("click", () => toggleGlassesMode());
  s3GlassesToggle.addEventListener("click", () => toggleGlassesMode());

  startBtn.addEventListener("click", () => startTraining({ headOnly: false, returnStage: 1 }));
  startPairedBtn?.addEventListener("click", () => startPairedTraining(1));
  calStepReadyBtn?.addEventListener("click", () => beginPairedPhase());
  goTestBtn.addEventListener("click", () => {
    if (calibrator.isReady()) setStage(3);
  });

  calCancelBtn.addEventListener("click", () => cancelTraining());
  calTarget.addEventListener("click", () => {
    if (stage === 2 && cal && cal.step === "B" && !cal.saving) finishTraining();
  });
  calTarget.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && stage === 2 && cal && cal.step === "B" && !cal.saving) {
      e.preventDefault();
      finishTraining();
    }
  });

  quickTuneBtn.addEventListener("click", () => startTraining({ headOnly: true, returnStage: 3 }));
  redoBtn.addEventListener("click", () => startTraining({ headOnly: false, returnStage: 3 }));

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
    calibrator.reset(true);
    calibrator.setSettings?.({ glassesMode });
    updateAccuracyPill();
    updateSetupUI();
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
        cancelTraining();
      } else if (resetArmed) {
        disarmReset();
      }
      return;
    }
    if ((e.key === " " || e.key === "Enter") && stage === 2 && pairedPending) {
      e.preventDefault();
      beginPairedPhase();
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
    try { preprocessor.reset(); } catch {}
    try { landmarker?.close?.(); } catch {}
  });

  // Boot in parallel
  syncGlassesUI();
  loadProfile();
  ensureModel();
  startCamera();
  setStage(1);
}
`;

export function renderVisionPage({ hasApp = false, acceptLanguage = "" } = {}) {
  const t = /^pt\b/i.test(acceptLanguage) ? pt : en;
  const nonce = randomBytes(16).toString("base64");
  const backLink = hasApp
    ? `<a class="btn-link sm" href="/">${esc(t.backApp)}</a>`
    : "";
  const openAppLink = hasApp
    ? `<a class="btn-link sm" href="/">${esc(t.openApp)}</a>`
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
<html lang="${t.lang}">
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
      <header class="head center">
        <h1>${esc(t.s1Title)}</h1>
        <p class="intro">${esc(t.s1Subtitle)}</p>
      </header>

      <div class="setup-shell">
        <div id="modelBox" class="progress-box">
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

        <div class="card cam-card">
          <div class="cam-frame">
            <video id="webcam" playsinline muted autoplay></video>
            <div id="camPlaceholder" class="cam-placeholder">
              ${eyeSvg}
              <span id="camPlaceholderText">${esc(t.camPlaceholder)}</span>
              <button id="camRetryBtn" type="button" class="ghost sm" hidden>${esc(t.retry)}</button>
            </div>
          </div>
          <div class="status-bar">
            <span id="statusDot" class="dot-ind"></span>
            <span id="statusLine">${esc(t.camWaiting)} · ${esc(t.statusAntiGlareOn)}</span>
          </div>
          <div class="setup-bar">
            <button id="glassesToggle" type="button" class="toggle-btn on" aria-pressed="true">
              <span>${esc(t.glassesLabel)}</span>
              <span class="toggle-state">
                <span id="glassesState">${esc(t.glassesOn)}</span>
                <span class="toggle-track" aria-hidden="true"><span class="toggle-thumb"></span></span>
              </span>
            </button>
            <div id="eyePreviewWrap" class="eye-preview-wrap">
              <span class="eye-preview-label">${esc(t.eyePreviewLabel)}</span>
              <canvas id="eyePreview" width="180" height="56"></canvas>
            </div>
          </div>
        </div>

        <div class="setup-actions">
          <button id="startBtn" type="button" class="lg" disabled>${esc(t.btnStart)}</button>
          <button id="startPairedBtn" type="button" class="ghost lg" disabled>${esc(t.btnStartPaired)}</button>
          <button id="goTestBtn" type="button" class="ghost lg" hidden>${esc(t.btnGoTest)}</button>
        </div>
        <div id="setupToast" class="setup-toast" role="status" aria-live="polite"></div>
      </div>
    </section>

    <section id="stage3" hidden>
      <header class="head">
        <h1>${esc(t.s3Title)}</h1>
        <p class="intro">${esc(t.s3Subtitle)}</p>
      </header>

      <div class="arena-toolbar">
        <div class="arena-toolbar-left">
          <span id="accPill" class="acc-pill">${esc(t.accEmpty)}</span>
          <button id="quickTuneBtn" type="button" class="sm">${esc(t.btnQuickTune)}</button>
          <button id="redoBtn" type="button" class="ghost sm">${esc(t.btnRedo)}</button>
          <button id="s3GlassesToggle" type="button" class="toggle-btn on" aria-pressed="true">
            <span>${esc(t.s3GlassesLabel)}</span>
            <span class="toggle-state">
              <span id="s3GlassesState">${esc(t.glassesOn)}</span>
              <span class="toggle-track" aria-hidden="true"><span class="toggle-thumb"></span></span>
            </span>
          </button>
        </div>
        <div class="arena-toolbar-right">
          ${openAppLink}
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

      <div class="arena-foot">
        <span id="arenaToast" class="toast" role="status" aria-live="polite"></span>
        <button id="resetBtn" type="button" class="quiet">${esc(t.btnReset)}</button>
      </div>
    </section>
  </div>
</main>

<div id="cal" role="dialog" aria-modal="true" hidden>
  <div class="cal-progress-line"><div id="calProgressBar" class="cal-progress-bar"></div></div>
  <div class="cal-hud">
    <p id="calPrompt" class="cal-prompt">${esc(t.pursuitPrompt)}</p>
    <div class="cal-cancel-wrap">
      <button id="calCancelBtn" type="button" class="ghost sm">${esc(t.calCancel)}</button>
    </div>
  </div>
  <div id="calTarget" role="button" tabindex="0" aria-label="${esc(t.headPrompt)}">
    ${headRingSvg}
    <div id="calDot" class="cal-dot pulse"></div>
  </div>
  <div id="calStepCard" class="cal-step-card" hidden>
    <h2 id="calStepTitle"></h2>
    <p id="calStepDesc"></p>
    <button id="calStepReadyBtn" type="button" class="lg">${esc(t.pairedReady)}</button>
  </div>
</div>

<div id="gazeDot" hidden aria-hidden="true"></div>
<div id="confirmRing" aria-hidden="true"></div>

<script id="midas-i18n" type="application/json" nonce="${nonce}">${i18nJson}</script>
<script type="module" nonce="${nonce}">${clientScript}</script>
</body>
</html>`;

  return { html, nonce };
}
