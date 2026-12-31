# <img src=".claude-plugin/icon.png" width="30" height="30" alt="" align="absmiddle" /> Midas: editor visual de design de UI para agentes de código

**O toque de Midas no seu app rodando: clique em qualquer elemento, diga o que mudar e veja seu agente de código transformar a interface.**

[![versão no npm](https://img.shields.io/npm/v/midas-ui)](https://www.npmjs.com/package/midas-ui)
[![downloads no npm](https://img.shields.io/npm/dt/midas-ui)](https://www.npmjs.com/package/midas-ui)
[![Midas: visual UI design editor MCP on mcprush](https://mcprush.com/badge/midas-visual-ui-design-editor-mcp/score.svg)](https://mcprush.com/to/midas-visual-ui-design-editor-mcp?ref=badge)
[![M8ven Score](https://m8ven.ai/badge/mcp/1pedrogabriel/midas)](https://m8ven.ai/mcp/1pedrogabriel/midas?s=readme)
[![Licença: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Add to Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](https://cursor.com/en/install-mcp?name=midas&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIm1pZGFzLXVpIiwic2VydmUiXX0%3D)

[English](README.md) · [Arquitetura](ARCHITECTURE.md) · [Segurança](SECURITY.md) · [Changelog](CHANGELOG.md)

![Arrastando o painel dourado do Midas sobre um dashboard SaaS, transformando um alerta em banner crítico, estilizando todos os 4 cards de KPI da mesma classe de uma vez e desfazendo com 1 clique](docs/media/demo.gif)

<sub>Midas real, agente roteirizado: no seu projeto, cada edição leva o tempo do seu agente.</sub>

## Por que usar o Midas?

Quando você ajusta uma interface usando um agente de código, metade do tempo vai embora tentando explicar *qual* elemento quer mudar ("o segundo card, aquele embaixo do subtítulo") e alternando o tempo todo entre o navegador e o terminal.

O Midas coloca um painel leve dentro da própria aba do seu navegador:

- **Aponte, não descreva.** Clique em qualquer elemento e o seu agente (Claude Code, Codex, Cursor, Antigravity ou outro cliente MCP) recebe o arquivo exato, a linha, o componente e os estilos.
- **Fique na mesma tela.** Digite, dite por voz ou teste CSS ao vivo ali mesmo. Enfileire vários pedidos enquanto o agente trabalha.
- **Revise antes de aplicar.** As mudanças ficam em um rascunho isolado ou numa branch temporária até você aprovar o diff, com **Desfazer** em 1 clique na última edição.

O Midas foi feito para melhorar sites e apps web reais rodando localmente em qualquer stack — ele não desenha mockups, não gera imagens e não edita arquivos do Figma.

## Começo rápido

**1. Instale uma vez** (Node.js 22.13+):

```sh
npx -y midas-ui
```

Ou peça para o seu próprio agente instalar:

> Instale o Midas (`npx -y midas-ui`) para eu editar o design do meu site visualmente.

**2. Abra o Midas pelo agente**

Reabra o agente, abra a pasta do seu projeto web e rode `/midas` (ou `$midas` no Codex), ou simplesmente peça:

> **Abra o Midas e aguarde edições visuais.**

Já está com o servidor de dev rodando? Passe a URL local dele:

> **Abra o Midas para http://127.0.0.1:3000 e aguarde edições visuais.**

**3. Aponte e edite**

Na aba que o Midas abrir, clique num elemento, descreva a mudança e pressione **Enviar** (`Ctrl/Cmd+Enter`). Ao terminar, clique em **Revisar e aplicar** para conferir o diff e salvar, e diga ao agente **"Feche o Midas."**

<details>
<summary>Outras formas de instalar, comandos da CLI e plugins</summary>

### Comandos do instalador

```sh
npx -y midas-ui                  # configura todos os agentes detectados
npx -y midas-ui install claude   # ou codex, cursor, agy (Antigravity)
npx -y midas-ui doctor           # verifica a instalação sem alterar nada
npx -y midas-ui update           # atualiza runtime, entrada MCP e skill
npx -y midas-ui uninstall        # remove entrada MCP e skill
npx -y midas-ui --project        # grava a configuração na pasta atual
```

A partir de um clone local ou ZIP extraído, rode `node cli.js install <agente>` e `node cli.js doctor <agente>`. O instalador mantém uma cópia versionada em `~/.midas/runtime` para sobreviver à limpeza de cache do npm (cópias sem uso são removidas após 7 dias).

### Configuração manual via MCP (sem a skill `/midas`)

As opções abaixo registram apenas o servidor MCP (o agente ainda consegue operar o Midas pelas instruções do servidor; rode `npx -y midas-ui install <agente>` depois se quiser o `/midas`). Use apenas um método por agente.

- **Claude Code:** `claude mcp add midas --scope user -- npx -y midas-ui serve`
- **Codex:** `codex mcp add midas -- npx -y midas-ui serve`
- **Cursor:** clique em **Add to Cursor** acima ou adicione o JSON abaixo em `~/.cursor/mcp.json`
- **VS Code:** [Instalar no VS Code](https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522midas%2522%252C%2522command%2522%253A%2522npx%2522%252C%2522args%2522%253A%255B%2522-y%2522%252C%2522midas-ui%2522%252C%2522serve%2522%255D%257D)
- **Outros clientes MCP** (Antigravity, Windsurf, Gemini CLI, etc.):

```json
{
  "mcpServers": {
    "midas": { "command": "npx", "args": ["-y", "midas-ui", "serve"] }
  }
}
```

### Plugins e instalação pelo GitHub

| Agente | Comandos |
| --- | --- |
| Claude Code | `/plugin marketplace add 1PedroGabriel/midas` e depois `/plugin install midas@midas` |
| Codex | `codex plugin marketplace add 1PedroGabriel/midas` e depois `codex plugin add midas@midas` |
| Antigravity | `agy plugin install https://github.com/1PedroGabriel/midas` |

O repositório também inclui um manifesto de plugin para o Cursor (`.cursor-plugin/`). Para instalar direto do GitHub em vez do npm (prefira uma tag de release revisada em vez de `HEAD`): `npx -y --allow-remote=root https://github.com/1PedroGabriel/midas/archive/HEAD.tar.gz`. Os agentes também podem seguir o [INSTALL.md](INSTALL.md).

</details>

## Exemplos: o que dá para fazer no dia a dia

### 1. Arraste o painel pela tela — edite 1 item exclusivo ou todos da mesma classe
O Midas flutua por cima da página inteira — arraste o cabeçalho dele para qualquer canto, clique em um único elemento no modo **Inspecionar** (`Alt+I`) ou use `Shift+clique` para selecionar vários:
- **Item único:** *"Transforme este alerta em um banner vermelho crítico com um botão Acknowledge."*
- **Todos os itens da mesma classe ou componente:** *"Adicione uma borda superior dourada em todos os cards de KPI."*

### 2. Edite estilos ao vivo direto no navegador (1 item ou todos iguais, sem esperar o agente)
Abra a gaveta **Estilos** para testar cores, tipografia, espaçamento e bordas na hora — retorno instantâneo, **sem esperar resposta do agente**. Alterne o **Escopo** entre **Só este item** e **Todos iguais** (agrupa instâncias do mesmo componente ou elementos com a mesma classe CSS), compare **Ver antes / Ver depois** e só clique em **Enviar** (mesmo sem digitar texto) quando gostar do resultado.

![Editando um card de KPI ao vivo na gaveta Estilos do Midas sem esperar o agente, alternando o Escopo de Só este item para Todos iguais para mudar os 4 cards juntos e comparando antes e depois](docs/media/styles-demo.gif)

### 3. Criar algo onde ainda não existe nada (modo Recorte)
Troque para o modo **Recorte** (`Alt+R`) e arraste uma caixa numa área vazia (o Midas envia a `Área L×A` relativa ao contêiner):
- *"Adicione um selo de pico de requisições ao vivo nesta área vazia."*
- *"Coloque uma barra de busca e um filtro aqui combinando com o estilo da navbar."*

![Arrastando uma caixa de Recorte em uma área vazia de um gráfico e pedindo para o Midas criar um selo de pico de requisições exatamente naquele espaço](docs/media/crop-demo.gif)

### 4. Fazer uma rodada de revisão visual em lote
Percorra a página e mande 4 ou 5 ajustes seguidos sem precisar esperar cada um terminar:
1. Clique no subtítulo da hero → *"Encurte para caber em uma linha."*
2. Clique no ícone do menu mobile → *"Aumente a área de toque para 44×44px."*
3. Clique nos links do rodapé → *"Organize em 3 colunas no desktop."*

Os pedidos entram na fila automaticamente (**Na fila** → **Em andamento** → **Concluído**). No final, clique em **Revisar e aplicar** para revisar tudo num único diff.

### 5. Ditar por voz e deixar o Midas capturar erros automaticamente
Segure `Alt+V` (ou clique no botão de microfone) para ditar — há uma janela de revisão de 1,2s onde `Esc` cancela antes de enviar. Se alguma mudança quebrar a página ou falhar uma requisição HTTP, o Midas manda os erros de console e a saída do servidor direto para o agente corrigir sem você precisar copiar logs.

## Pontos-chave

- **Qualquer stack web, zero mudança no app:** Funciona com React, Vue, Svelte, Next.js, Astro, Rails, Django, Laravel ou uma pasta simples com `index.html`. Não adiciona dependência nem código ao seu projeto.
- **Seguro por padrão:** Quando o Midas sobe seu app ou serve HTML estático, o agente edita apenas `.midas-drafts/`. Em repositórios git via proxy, as edições ficam numa branch temporária `midas/preview-*`. Nada altera seus arquivos reais até você clicar em **Aplicar**.
- **Seu navegador, seu agente:** Continue no Chrome, Edge, Firefox ou Arc usando o agente de código que você já prefere.
- **100% local e privado por padrão:** Roda apenas em `127.0.0.1` com token por sessão e validação de origem. Sem conta ou serviço em nuvem; a telemetria anônima é estritamente opt-in e desativada por padrão ([TELEMETRY.md](TELEMETRY.md)).

## Comparação

Selecionar elementos para um agente já existe em algumas IDEs. O Midas é para quem prefere usar o próprio navegador junto com o agente que já roda no terminal ou na IDE.

| Ferramenta | Onde você seleciona | Quem faz a mudança |
| --- | --- | --- |
| **Midas** | O seu navegador, qualquer app web local | Claude Code, Codex, Cursor, Antigravity ou outro cliente MCP, com fila de pedidos, prévia de CSS ao vivo e rascunhos isolados |
| [Cursor Design Mode](https://cursor.com/blog/design-mode) | Navegador embutido do Cursor | Agente do Cursor |
| [Ferramentas de navegador do VS Code](https://code.visualstudio.com/docs/agents/run/browser-tools) | Navegador integrado do VS Code | Copilot no VS Code |
| [Claude Code Desktop](https://code.claude.com/docs/en/desktop) | Painel de prévia do app desktop | Claude no app desktop |
| [React Grab](https://github.com/aidenybai/react-grab) | O seu navegador | Qualquer agente (copia o contexto para a área de transferência) |
| [Stagewise](https://github.com/stagewise-io/stagewise) | A própria IDE agêntica | O próprio agente |
| [Onlook](https://github.com/onlook-dev/onlook) | O próprio app desktop | Seu Claude Code ou Codex, comandado pelo app |

Se uma ferramenta embutida já resolve o seu fluxo, ótimo. O Midas se destaca quando seu agente roda no terminal, quando você quer manter o seu navegador e ambiente de dev, ou quando quer enfileirar vários ajustes visuais e revisar o diff antes de tocar nos arquivos.

## Referência

<details>
<summary>Atalhos de teclado e dicas de seleção</summary>

| Teclas | Ação |
| --- | --- |
| `Alt+I` | **Inspecionar:** passe o mouse e clique para selecionar (padrão) |
| `Alt+N` | **Navegar:** usar a página normalmente |
| `Alt+R` | **Recortar:** arraste para selecionar elementos dentro ou uma área vazia (`Área L×A`) |
| `Shift+clique` | Adicionar ou remover um elemento da seleção |
| `Alt+clique` | Selecionar o filho exato sob o cursor (ex.: um traço de SVG) |
| `Alt+S` | Selecionar o elemento em foco (`Tab` até ele primeiro); aperte de novo para devolver o foco |
| `Alt+↑` / `Alt+↓` | Mover seleção para o pai / primeiro filho |
| `Alt+V` | Segure para ditar por voz (`Esc` cancela na janela de 1,2s) |
| `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` | Desfazer / refazer prévia de CSS (com foco na página) |
| `Ctrl/Cmd+Enter` | Enviar o pedido a partir do painel |
| `Esc` | Cancelar envio por voz, cancelar recorte ou limpar seleção |
| Setas na alça | Mover o painel (`Shift` para passos maiores); clique duplo no cabeçalho restaura |

No macOS, `Alt` é a tecla `Option`. Sem seleção ativa, o pedido vale para a página inteira. Em listas dinâmicas, dê um `data-record-id` único aos itens para a seleção acompanhar reordenações.

</details>

<details>
<summary>Como funcionam rascunhos, modo proxy e reload ao vivo</summary>

- **Rascunhos gerenciados (padrão):** Para pastas de HTML puro e projetos com script `dev`, `start`, `start:dev` ou `serve` (incluindo subpastas comuns de monorepos como `web`, `frontend`, `client`, `app`, `apps/web`, `packages/web`), o Midas cria uma cópia em `.midas-drafts/` (ignorada pelo git), sobe seu servidor de dev nela e faz proxy em `127.0.0.1`. Os arquivos originais só são alterados quando você clica em **Aplicar no projeto** na aba de diff (ou aprova no chat). Rascunhos não aplicados continuam na sessão seguinte.
- **Servidor de dev externo (modo proxy):** Passe a URL local de um servidor já rodando (ou deixe o Midas se conectar automaticamente a uma porta local ativa). Em raízes git, as edições ficam numa branch temporária `midas/preview-*` até você clicar em **Revisar e incorporar**. Fora de repositórios git, as edições vão direto aos arquivos do projeto.
- **Atualização ao vivo:** Preserva o HMR nativo, troca tags `<link>` de CSS no lugar, faz fallback limpo se o HMR ficar silencioso (como em bind mounts Docker/WSL) e pausa o reload automático se detectar loop (2+ reloads em 12s).
- **Desfazer e cancelar:** Cancelar um pedido aberto ou clicar em **Desfazer** no último pedido concluído restaura o snapshot anterior (versões canceladas são salvas em `.midas-drafts/cancelled/`).
- **Segurança:** Escuta só em `127.0.0.1`, valida `Host`/`Origin` em HTTP e WebSocket, exige token por sessão e trata conteúdo da página como dado não confiável. Detalhes em [ARCHITECTURE.md](ARCHITECTURE.md) e [SECURITY.md](SECURITY.md).

</details>

<details>
<summary>Solução de problemas</summary>

- **URL de proxy recusada:** Passe apenas a origem raiz local `http://` (`localhost`, `127.0.0.1` ou `[::1]`, ex.: `http://127.0.0.1:3000`) — sem `https://`, caminho, query string ou credenciais.
- **O agente parou de escutar:** Se um pedido ficar 15s sem resposta, o painel avisa. Qualquer mensagem na mesma conversa retoma o agente e os pedidos na fila continuam lá.
- **`Escopo: Todos iguais` altera só um item:** Requer uma coordenada `source` compartilhada (metadados de dev de React/Vue/Svelte) ou uma classe CSS compartilhada no elemento. Elementos sem classe e sem origem compartilhada aplicam-se apenas à seleção atual.
- **CSP estrita no modo proxy:** O Midas adapta os cabeçalhos CSP no proxy local (propagando nonces de script e removendo `upgrade-insecure-requests`). Se algo ainda for bloqueado, confira o console do navegador.
- **Reload automático pausado:** Acionado quando o servidor recarrega 2+ vezes em 12s; use o botão manual **Recarregar** no painel.
- **Problemas de configuração ou execução:** Rode `npx -y midas-ui doctor` e inclua a saída num [relato de bug](https://github.com/1PedroGabriel/midas/issues/new?template=bug_report.yml). Use `DEBUG=midas` para stack traces.

</details>

<details>
<summary>Perguntas frequentes</summary>

**Quais frameworks funcionam?** Qualquer app web com servidor de dev local (React, Vue, Svelte, Angular, Next.js, Nuxt, Astro, Remix, Rails, Django, Laravel, etc.) ou uma pasta com `index.html`.

**Ele envia meu código ou dados para algum lugar?** Não. O Midas é local e privado por padrão — a telemetria anônima opcional (`session_started`, `request_sent`, `version`) é estritamente opt-in e fica desativada até você ativar (veja [TELEMETRY.md](TELEMETRY.md)). A voz usa a API do navegador ou um CLI local opcional do Whisper. Seu agente envia apenas o que lê normalmente ao próprio provedor de modelo.

**O Midas consome tokens enquanto fica ocioso?** Não — aguardar em `wait_for_request` consome **0 tokens** (os keepalives de 20s são notificações MCP de progresso, não turnos do modelo). Em agentes instalados, a espera fica aberta por até 30 minutos antes de um curto turno de renovação. Diga **"Feche o Midas"** ao sair por várias horas.

**O `/midas` não aparece.** Configurações manuais (`mcp add` ou JSON) registram só o servidor MCP. Rode `npx -y midas-ui install <agente>`, ou peça direto no chat para o agente abrir o Midas.

</details>

## Contribuição

`tests/fixture/` é um app React pequeno para testar o painel: rode `npm ci`, inicie com `npm run dev` e peça ao agente para abrir o Midas nessa URL local. Veja o [CONTRIBUTING.md](CONTRIBUTING.md) para os testes e o processo de release.

## Autor e Licença

Criado por [Pedro Gabriel](https://github.com/1PedroGabriel). Distribuído sob a [Licença MIT](LICENSE).
