# Midas

**Aponte para qualquer elemento do seu app rodando e o seu agente de código faz a mudança.**

[![npm](https://img.shields.io/npm/v/midas-ui)](https://www.npmjs.com/package/midas-ui)
[![Licença: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Add to Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](https://cursor.com/en/install-mcp?name=midas&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIm1pZGFzLXVpIiwic2VydmUiXX0%3D)

[English](README.md) · [Arquitetura](ARCHITECTURE.md) · [Segurança](SECURITY.md) · [Changelog](CHANGELOG.md)

![Seleção de um cartão, prévia de uma cor de fundo e envio do pedido; o agente informa o progresso, depois conclui, e a linha do rascunho mostra um arquivo alterado](docs/media/demo.gif)

O Midas dá aos agentes de código de terminal e de IDE olhos no seu navegador de verdade. Abra o app local, clique no elemento que você quer, experimente CSS ao vivo num painel flutuante e envie o pedido. Claude Code, Codex, Cursor ou Antigravity recebe o arquivo e a linha de origem, o componente e os estilos que você testou, edita o código e responde no painel. Os pedidos entram numa fila enquanto o agente trabalha. Quando o próprio Midas serve o app, as edições ficam num rascunho que você aplica num lote revisado. Funciona com qualquer stack web, roda só na sua máquina e não precisa de chave de API, conta nem mudança no app.

## Começo rápido

1. Instale para os agentes da sua máquina (Node.js 22.13 ou mais recente):

   ```sh
   npx -y midas-ui
   ```

2. Reabra o agente, abra o projeto web e peça: **"Abra o Midas e aguarde edições visuais."**
3. Na aba que abrir, clique num elemento, descreva a mudança e pressione **Enviar ao agente**.

## Instalação

### Recomendado: o instalador

```sh
npx -y midas-ui                  # todos os agentes detectados
npx -y midas-ui install claude   # ou codex, cursor, agy (Antigravity)
```

Ele adiciona o servidor MCP `midas` e a skill `/midas` à configuração do usuário, preserva as outras configurações e, no Codex, pré-aprova todas as ferramentas do Midas menos a aplicação do rascunho. Confira a instalação com:

```sh
npx -y midas-ui doctor
```

A partir de um clone local ou ZIP extraído, rode `node cli.js install <agente>` (e `node cli.js doctor <agente>` para conferir).

| Comando | O que faz |
| --- | --- |
| `npx -y midas-ui install [agentes]` | Configura os agentes (comando padrão) |
| `npx -y midas-ui update [agentes]` | Atualiza o runtime, a entrada MCP e a skill |
| `npx -y midas-ui doctor [agentes]` | Verifica a configuração sem alterar nada |
| `npx -y midas-ui uninstall [agentes]` | Remove a entrada MCP e a skill |
| `npx -y midas-ui vision` | Baixa os modelos locais de olhar e abre o estúdio de adaptação e teste ao vivo |
| `--project` | Grava a configuração na pasta atual em vez do perfil |

O instalador guarda uma cópia versionada do Midas em `~/.midas/runtime`, para que a configuração dos agentes sobreviva à limpeza do cache do npm. Cópias que nenhuma configuração usa mais são apagadas após 7 dias.

### Alternativas

Cada opção abaixo adiciona só o servidor MCP. O agente consegue operar o Midas pelas instruções do próprio servidor; para ter a skill `/midas`, rode depois `npx -y midas-ui install <agente>`. Use um método por agente: o `doctor` avisa quando um plugin do Claude Code e uma entrada do usuário iniciam o Midas ao mesmo tempo.

**Claude Code**

```sh
claude mcp add midas --scope user -- npx -y midas-ui serve
```

**Codex**

```sh
codex mcp add midas -- npx -y midas-ui serve
```

**Cursor:** clique em **Add to Cursor** acima ou adicione o JSON abaixo em `~/.cursor/mcp.json`.

**Outros clientes MCP** (Antigravity, Windsurf, Gemini CLI e outros) usam este JSON; o VS Code tem um link de um clique abaixo:

```json
{
  "mcpServers": {
    "midas": { "command": "npx", "args": ["-y", "midas-ui", "serve"] }
  }
}
```

[Instalar no VS Code](https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522midas%2522%252C%2522command%2522%253A%2522npx%2522%252C%2522args%2522%253A%255B%2522-y%2522%252C%2522midas-ui%2522%252C%2522serve%2522%255D%257D)

### Plugins

| Agente | Comandos |
| --- | --- |
| Claude Code | `/plugin marketplace add 1PedroGabriel/midas` e depois `/plugin install midas@midas` |
| Codex | `codex plugin marketplace add 1PedroGabriel/midas` e depois `codex plugin add midas@midas` |
| Antigravity | `agy plugin install https://github.com/1PedroGabriel/midas` |

O repositório também traz um manifesto de plugin do Cursor (`.cursor-plugin/`). Para instalar o pacote diretamente do GitHub em vez do npm (ainda é preciso acesso ao registro npm ou um cache local do npm preenchido para as dependências; prefira uma tag de release ou commit revisado em vez de `HEAD`): `npx -y --allow-remote=root https://github.com/1PedroGabriel/midas/archive/HEAD.tar.gz`. Você também pode pedir ao agente que siga o [INSTALL.md](INSTALL.md).

## Uso

| Agente | Como iniciar |
| --- | --- |
| Claude Code, Antigravity | `/midas`, ou peça no chat |
| Codex | Escolha `$midas` nas skills, ou peça no chat |
| Cursor | Escolha `midas` no menu de barra, ou peça no chat |
| Modo Vision | `/midas vision` no agente (ou `npx -y midas-ui vision`) para adaptar o olhar com cabeça livre e testar olhar + voz |

### Fluxo A — Rascunho gerenciado (padrão para HTML puro e projetos com script `dev`/`start`)

Para pastas com `index.html`/`index.htm` **e** qualquer projeto web cujo `package.json` tenha script `dev` ou `start` (ou quando você passa um `command` explícito):

1. Abra a pasta do projeto no agente e peça: **"Abra o Midas e aguarde edições visuais."**
2. O Midas cria um rascunho isolado em `.midas-drafts/`, inicia seu servidor de dev dentro dele (ou serve o HTML estático), faz proxy em `127.0.0.1` com atualização ao vivo (HMR nativo ou SSE/troca quente de CSS) e abre o navegador.
3. Envie pedidos pelo navegador (passos abaixo). O agente edita só `.midas-drafts/`, nunca os originais.
4. Quando gostar da prévia, clique em **Revisar e aplicar** no painel. Uma aba nova mostra o diff completo.
5. Clique em **Aplicar no projeto** nessa aba, e os arquivos são gravados num lote só. Você também pode pedir ao agente no chat. Rascunhos não aplicados são retomados na próxima sessão.

### Fluxo B — Servidor de dev externo (modo proxy, sem rascunho)

Se o seu servidor de dev já estiver rodando (ou usar uma configuração própria fora do Midas):

1. Inicie o seu servidor de dev de sempre (por exemplo `npm run dev`).
2. No agente, informe a URL raiz local — por exemplo: **"Abra o Midas para http://127.0.0.1:3000 e aguarde edições visuais."**
3. O Midas faz proxy desse servidor em `127.0.0.1` mantendo o hot reload (HMR) e abre o navegador com o painel injetado.
4. As edições vão direto para os arquivos do projeto (sem rascunho); revise ou reverta com `git`.

### No navegador

1. Mantenha a conversa do agente aberta enquanto usa a aba que o Midas abriu.
2. Escolha um modo: **Inspecionar** (`Alt+I`, padrão) para selecionar elementos, **Recorte** (`Alt+R`) para arrastar uma região ou **Navegar** (`Alt+N`) para usar a página normalmente.
3. Selecione o alvo: clique num elemento, `Shift+clique` para adicionar ou remover, `Alt+clique` para o filho exato (como o traço de um SVG), `Alt+S` para o elemento em foco ou `Alt+↑`/`Alt+↓` para pai e primeiro filho. Sem seleção, o pedido vale para a página inteira.
4. *(Opcional)* Teste CSS ao vivo no painel, escolha o **Escopo** (**Só este item** ou **Todos iguais**), compare **Ver antes** / **Ver depois** ou use **Desfazer** / **Refazer**.
5. Descreva o que quer mudar (ou deixe em branco para aplicar só o CSS da prévia) e clique em **Enviar ao agente** (`Ctrl/Cmd+Enter`).
6. Acompanhe o status no painel (**Na fila** → **Em andamento** → **Concluído** / **Falhou**). O CSS da prévia fica na página até o pedido terminar. Você pode **Cancelar** pedidos abertos (com rascunho, os arquivos já gravados voltam a como estavam; veja [Rascunhos e segurança](#rascunhos-e-segurança)) ou **Limpar finalizados**.
7. Ao terminar, diga ao agente **"Feche o Midas."**

## Solução de problemas

- **URL de proxy recusada:** passe só a origem raiz local `http://` (`localhost`, `127.0.0.1` ou `[::1]`, ex.: `http://127.0.0.1:3000`) — sem `https://`, caminho, query string ou credenciais.
- **Painel não aparece no modo proxy:** uma Content Security Policy (CSP) estrita que permite só scripts com nonce bloqueia o `/__midas/overlay.js` injetado.
- **O agente parou de escutar:** o agente escuta até você interromper (por exemplo, com `Esc`) ou fechar. Se um pedido ficar 15 segundos sem ser atendido, o painel avisa; qualquer mensagem na mesma conversa retoma, e os pedidos na fila continuam lá.
- **`Escopo: Todos iguais` aplica só à seleção atual:** exige uma coordenada `source` detectada (HTML estático ou metadados de dev do framework). Sem ela, o painel avisa e aplica apenas ao item selecionado.
- **Problemas de configuração ou execução:** rode `npx -y midas-ui doctor` e inclua a saída num [relato de bug](https://github.com/1PedroGabriel/midas/issues/new?template=bug_report.yml). Defina `DEBUG=midas` para ver stack traces.

## Como funciona

O Midas é um servidor MCP local mais uma camada no navegador. Ele mostra o app num endereço `127.0.0.1` com o painel injetado:

- **Rascunhos gerenciados (qualquer servidor de dev):** informe a pasta do projeto (ou um `command` explícito). O Midas roda seu script `dev`/`start` dentro de `.midas-drafts/`, faz proxy em `127.0.0.1` mantendo o HMR e mostra um diff unificado antes de tocar nos arquivos originais.
- **Pastas de HTML estático (rascunho):** pastas com `index.html`/`index.htm` e sem script `dev`/`start` são servidas diretamente com uma cópia de rascunho.
- **Servidor já em execução (proxy externo, sem rascunho):** passe a `url` local (React, Vue, Svelte, Next.js, Astro, Rails, Django, Laravel, etc.). As edições vão direto para o projeto, revisadas com `git`.

As mudanças atualizam ao vivo sem apertar F5: o HMR nativo continua ativo quando disponível; caso contrário, o Midas envia atualizações via SSE (trocando `<link>` de CSS no lugar). Cada seleção leva `arquivo:linha:coluna` para HTML estático, coordenadas e nomes de componentes de builds de dev de React, Vue e Svelte, além do caminho no DOM, classes e estilos calculados. Detalhes no [ARCHITECTURE.md](ARCHITECTURE.md).

## Atalhos

| Teclas | Ação |
| --- | --- |
| Alt+I | Inspecionar: passe o mouse e clique para selecionar |
| Alt+N | Navegar: usar a página normalmente |
| Alt+R | Recortar: arraste uma região para selecionar o que está dentro |
| Shift+clique | Adiciona ou remove um elemento |
| Alt+clique | Seleciona o elemento exato sob o ponteiro, como o traço de um ícone |
| Alt+S | Seleciona o elemento com foco (chegue nele com Tab); de novo, devolve o foco à página |
| Alt+↑ / Alt+↓ | Seleciona o pai / o primeiro filho |
| Alt+V | Segure para falar (*push-to-talk*; congela o alvo do olhar quando ativo) e envie ao soltar |
| Alt+G | Seleciona o elemento sob o olhar quando o rastreamento estiver ativo |
| Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z | Desfaz / refaz o CSS em prévia (com o foco na página) |
| Ctrl/Cmd+Enter | Envia o pedido (a partir do painel) |
| Esc | Cancela o recorte ou limpa a seleção (com o foco na página) |
| Setas na alça | Movem o painel (Shift para passos maiores); clique duplo no cabeçalho restaura a posição |

No macOS, Alt é a tecla Option. Dê um `data-record-id` único a itens repetidos para a seleção acompanhá-los quando a lista muda de ordem.

## Rascunhos e segurança

- **Rascunhos.** Quando o Midas inicia seu app ou serve uma pasta de HTML estático, o agente edita uma cópia de trabalho em `.midas-drafts/` (ignorada pelo git). **Revisar e aplicar**, no painel, abre o diff numa página própria, que os scripts do seu app não conseguem ler nem clicar. Os arquivos só são gravados quando você clica no botão dessa página, ou quando pede ao agente no chat e aprova. Um arquivo alterado fora do rascunho bloqueia a aplicação em vez de ser sobrescrito. Rascunhos não aplicados são retomados na próxima sessão.
- **Cancelamento.** Cancelar um pedido que o agente já começou devolve o rascunho a como estava quando o agente o pegou, incluindo edições que você fez à mão nesse meio-tempo. As versões desfeitas são copiadas antes para `.midas-drafts/cancelled/`; um cancelamento posterior sobrescreve a cópia do mesmo arquivo. O agente precisa reverter as próprias edições quando não há rascunho, quando dois pedidos estavam em andamento ao mesmo tempo ou quando o arquivo original mudou nesse meio-tempo.
- **Além do design.** Junto com cada pedido, o agente recebe os erros da página, as requisições HTTP que falharam e a saída do servidor de dev. Assim ele pode corrigir uma API quebrada ou um serviço parado com as ferramentas e permissões de sempre.
- **Apps via proxy** não têm rascunho: o seu servidor de dev serve os originais, então as edições vão direto para o projeto, como qualquer edição do agente. Revise com o git.
- **Só local.** A prévia escuta em `127.0.0.1`, valida os cabeçalhos `Host` e `Origin` em requisições HTTP e upgrades de WebSocket via proxy e só aceita pedidos da fila vindos da própria página com um token por sessão. O navegador pode enfileirar pedidos e ler o status; não pode executar comandos. O conteúdo da página chega ao agente como dado não confiável. Veja o [SECURITY.md](SECURITY.md).
- **Sem telemetria.** O Midas não envia nada para lugar nenhum.

## Comparação

Selecionar um elemento para um agente já vem embutido em várias ferramentas. O Midas é para quem trabalha no próprio navegador com o agente que já usa no terminal ou na IDE.

| Ferramenta | Onde você seleciona | Quem faz a mudança |
| --- | --- | --- |
| **Midas** | O seu navegador, qualquer app web local | Claude Code, Codex, Cursor, Antigravity ou outro cliente MCP, por uma fila de pedidos com prévia de CSS ao vivo e rascunho opcional |
| [Cursor Design Mode](https://cursor.com/blog/design-mode) | O navegador embutido do Cursor | O agente do Cursor |
| [Ferramentas de navegador do VS Code](https://code.visualstudio.com/docs/agents/run/browser-tools) | O navegador integrado do VS Code ("Add Element to Chat") | O Copilot no VS Code |
| [Claude Code Desktop](https://code.claude.com/docs/en/desktop) | O painel de prévia do app desktop ("Select element") | O Claude no app desktop |
| [React Grab](https://github.com/aidenybai/react-grab) | O seu navegador | Qualquer agente: o contexto do elemento vai para a área de transferência para você colar |
| [Stagewise](https://github.com/stagewise-io/stagewise) | A própria IDE agêntica | O próprio agente |
| [Onlook](https://github.com/onlook-dev/onlook) | O próprio app desktop | O seu Claude Code ou Codex, comandado pelo app |

Se você já trabalha dentro de uma das ferramentas embutidas, talvez ela baste. O Midas ajuda quando o agente roda no terminal, quando você quer manter o seu navegador e o seu ambiente de dev, ou quando quer acumular vários pedidos e revisar o resultado antes de mexer nos arquivos.

## Perguntas frequentes

**Quais frameworks funcionam?** Qualquer app web com servidor de dev local: React, Vue, Svelte, Angular, Next.js, Nuxt, Astro, Remix, Rails, Django, Laravel e outros. Uma pasta com `index.html` nem precisa de servidor. O Midas não adiciona dependência nem código ao app.

**Ele envia meu código ou meus dados para algum lugar?** Não. Não há telemetria, conta nem serviço hospedado. O único acesso à rede é o npm baixando o pacote e as dependências; depois disso o Midas funciona offline. O seu agente envia o que lê ao próprio provedor de modelo, como em qualquer outra edição.

**O `/midas` não aparece.** As configurações de uma linha (`mcp add`) e por JSON não instalam a skill. Rode `npx -y midas-ui install <agente>`, ou só peça ao agente para abrir o Midas.

## Contribuição

`tests/fixture/` é um app React pequeno para testar o painel: rode `npm ci`, inicie o servidor de dev com `npm run dev` e peça ao agente para abrir o Midas apontando para a URL local dele. Veja o [CONTRIBUTING.md](CONTRIBUTING.md) para os testes e o processo de release.

## Licença

[MIT](LICENSE)
