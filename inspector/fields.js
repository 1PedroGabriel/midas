export function buildFields($, change) {
  const groups = {
    Cores: { "background-color": "Fundo", color: "Texto" },
    Vetor: {
      fill: "Preenchimento",
      stroke: "Traço",
      "stroke-width": "Espessura",
    },
    Tipografia: {
      "font-family": "Família",
      "font-size": "Tamanho",
      "font-weight": "Peso",
      "line-height": "Altura",
      "letter-spacing": "Espaçamento",
      "text-align": "Texto",
    },
    Espaçamento: { padding: "Padding", margin: "Margem", gap: "Intervalo" },
    Aparência: {
      border: "Borda",
      "border-radius": "Raio",
      "box-shadow": "Sombra",
      opacity: "Opacidade",
    },
    Layout: {
      width: "Largura",
      height: "Altura",
      display: "Display",
      "align-items": "Itens",
      "justify-content": "Distribuição",
      "flex-direction": "Direção",
    },
  };
  const inputs = {};
  for (const [name, fields] of Object.entries(groups)) {
    const details = document.createElement("details");
    details.innerHTML = "<summary>" + name + "</summary>";
    details.open = name === "Cores";
    if (name === "Vetor") {
      details.id = "vector";
      details.open = true;
      details.hidden = true;
    }
    for (const [prop, title] of Object.entries(fields)) {
      const label = document.createElement("label"),
        input = document.createElement("input");
      label.textContent = title;
      input.type =
        name === "Cores" || ["stroke", "fill"].includes(prop)
          ? "color"
          : "text";
      input.id = prop;
      input.autocomplete = "off";
      input.oninput = () => {
        const v = input.value.trim();
        if (v && (!CSS.supports(prop, v) || /url\s*\(|\\/i.test(v))) return;
        change(prop, v);
      };
      inputs[prop] = input;
      label.append(input);
      details.append(label);
    }
    $("fields").append(details);
  }
  return inputs;
}
