export function connect($, token) {
  let last = "",
    busy = false,
    rev;
  async function rpc(message) {
    const res = await fetch("/__open_designer", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw Error("Pedido recusado (" + res.status + ")");
    // Static mode has no HMR: the host bumps X-OD-Rev when files change.
    const next = res.headers.get("x-od-rev");
    if (next !== null && rev !== undefined && next !== rev) location.reload();
    rev = next;
    const jobs = await res.json();
    $("status").textContent = "";
    $("status").setAttribute("data-online", "");
    const snapshot = JSON.stringify(jobs);
    if (snapshot === last) return;
    last = snapshot;
    $("jobs").replaceChildren();
    for (const j of jobs.reverse()) {
      const p = document.createElement("p");
      const waiting =
        j.status === "queued" || (j.status === "active" && !j.feedback);
      const label = waiting
        ? "Na fila · aguardando o agente"
        : {
            active: "Em andamento",
            done: "Concluído",
            failed: "Falhou",
            cancelled: "Cancelado",
          }[j.status];
      p.dataset.state = j.status;
      const heading = document.createElement("strong"),
        description = document.createElement("span");
      heading.textContent = label;
      description.textContent = waiting
        ? j.prompt.slice(0, 70) +
          " · Se a conversa parou, peça para verificar a fila."
        : j.feedback || j.prompt.slice(0, 70);
      p.append(heading, description);
      if (["queued", "active"].includes(j.status)) {
        const button = document.createElement("button");
        button.textContent = "Cancelar";
        button.onclick = () => rpc({ action: "cancel", id: j.id }).catch(error);
        p.append(button);
      }
      $("jobs").append(p);
    }
  }
  function error(e) {
    $("notice").textContent = e.message;
  }
  async function poll() {
    if (busy) return;
    busy = true;
    try {
      await rpc({ action: "poll" });
    } catch {
      $("status").removeAttribute("data-online");
      $("status").textContent = "Reconectando…";
    } finally {
      busy = false;
    }
  }
  return { rpc, error, poll };
}
