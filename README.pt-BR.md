# Midas

Aponte para qualquer elemento do seu app rodando e o seu agente de código faz a mudança.

[English](README.md) · [Arquitetura](ARCHITECTURE.md) · [Contribuição](CONTRIBUTING.md)

Modo de design visual para qualquer app web local. Selecione elementos no navegador, experimente CSS e envie o pedido para a conversa do agente que abriu a página. Funciona com Claude Code, Codex, Cursor e Antigravity. Não precisa de chave de API, serviço hospedado nem mudança no app.

- **Qualquer stack web:** React, Vue, Svelte, Angular, Next, Nuxt, Astro, Remix, HTML puro, Rails, Django, Laravel… Se o app tem servidor de dev, o Midas roda na frente dele mantendo o hot reload; pastas de HTML puro não precisam de nada.
- **Aponta para o código:** cada seleção leva o arquivo e o componente quando o app os expõe (JSX/TSX e HTML com linha e coluna exatas), além do caminho no DOM, classes e estilos, para o agente editar o lugar certo.
- **Página inteira ou um elemento:** sem seleção, o pedido vale para a página inteira.

Requer Node 22.13+, npm, um agente com MCP e um projeto local confiável.

## Instalação

Execute uma vez, de qualquer pasta. O comando configura todos os agentes detectados no seu perfil:

    npx -y midas-ui

Acrescente `install claude` (ou `codex`, `cursor`, `agy`) para instalar em um agente só. Reabra o agente e aprove o servidor quando pedido.

Sem acesso ao registro npm, instale pelo GitHub:

    npx -y --allow-remote=root https://github.com/1PedroGabriel/midas/archive/HEAD.tar.gz

Você também pode pedir ao agente que instale seguindo o [INSTALL.md](INSTALL.md). Com o código ou o ZIP extraído, execute `node cli.js`.

Para manutenção, troque `install` por `doctor`, `update` ou `uninstall`, seguido dos mesmos agentes. `install --project` grava a configuração no projeto em vez do perfil. O cache em `~/.midas/runtime` pode ficar após a remoção.

## Uso

Peça **“Abra o Midas neste projeto e continue aguardando pedidos”**. O navegador abre na mesma máquina. Selecione um elemento e peça, por exemplo, “Aumente o padding deste cartão para 24px”. Mantenha o agente rodando e peça para fechar o modo de design no fim. Atalhos por agente estão no [README em inglês](README.md#use).

Shift adiciona ou remove itens. Alt+N navega, Alt+I inspeciona, Alt+R recorta, Esc limpa, Ctrl/Cmd+Z desfaz e Ctrl/Cmd+Enter envia. Arraste o cabeçalho para mover o painel; clique duplo restaura a posição. Um `data-record-id` único permite seguir itens repetidos quando a posição muda.

**Rascunho.** Quando o próprio Midas serve o app, as mudanças ficam numa cópia em `.midas-drafts/`. Diga **“aplicar”** no chat para revisar e gravar o lote. Originais alterados por fora e exclusões bloqueiam a aplicação, e o rascunho pendente é retomado na próxima sessão. Quando o seu servidor de dev serve o app, as edições vão direto para o projeto.

**Espera.** Cada espera do MCP dura até 25 segundos e o agente repete até você parar. Se ele parar, peça para retomar na mesma conversa. Cancelar não desfaz arquivos.

## Desenvolvimento

`tests/fixture/` é um app React e TypeScript pequeno usado nos testes de navegador. Execute `npm ci` e `npm run design` para ver o inspetor nele. Veja o [CONTRIBUTING.md](CONTRIBUTING.md).

## Licença

[MIT](LICENSE)
