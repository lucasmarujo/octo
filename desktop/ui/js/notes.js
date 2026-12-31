import { $, h, storage, svg } from './dom.js';
import { closeDialog, openDialog } from './dialogs.js';
import { language, t } from './i18n.js';
import { ICON_GIFT } from './icons.js';

const SEEN_KEY = 'octo.notesSeen';

export const NOTES = [
  {
    version: '0.2.83',
    date: '2026-12-31',
    en: [
      'The mouse side buttons step back and forward through the overview, the pages and the agents you opened, skipping any that were closed.',
      'The short messages can sit at the bottom of the window instead of the top, so they stop covering the buttons up there. Settings › Appearance › Toast position.',
      'A ctrl-click on a terminal link opens it once, not twice.',
    ],
    'pt-BR': [
      'Os botões laterais do mouse voltam e avançam pela visão geral, pelas páginas e pelos agentes que você abriu, pulando os que foram fechados.',
      'As mensagens curtas podem ficar embaixo da janela em vez de em cima, para não cobrir os botões de lá. Configurações › Aparência › Posição dos avisos.',
      'Um ctrl-clique em um link do terminal abre o link uma vez, não duas.',
    ],
  },
  {
    version: '0.2.82',
    date: '2026-12-30',
    en: [
      'The overview has a fourth view, Canvas: every project, agent and subagent on one endless board you can drag and zoom.',
      'Click a project or an agent to get closer and type right in its terminal. Ctrl ] or See all takes you back.',
      'A light runs around whoever is working, and the lines flow to each subagent until it finishes.',
      'Click a subagent to read what it does and to send its agent a message about it.',
      'Make it yours in Appearance: glass or solid projects, liquid or dotted background, color, speeds, letter size and glow.',
    ],
    'pt-BR': [
      'A visão geral tem uma quarta visão, o Canvas: todos os projetos, agentes e subagentes em um quadro sem fim, que você arrasta e aproxima.',
      'Clique em um projeto ou agente para chegar perto e digite direto no terminal dele. Ctrl ] ou Ver tudo leva você de volta.',
      'Uma luz corre em volta de quem está trabalhando, e as linhas correm até cada subagente enquanto ele não termina.',
      'Clique em um subagente para ler o que ele faz e mandar ao agente dele uma mensagem sobre isso.',
      'Deixe do seu jeito em Aparência: projetos de vidro ou opacos, fundo líquido ou de bolinhas, cor, velocidades, tamanho da letra e brilho.',
    ],
  },
  {
    version: '0.2.81',
    date: '2026-12-28',
    en: [
      'Dictation has a new main engine, Cohere Transcribe 2 Nano: 14 languages, on any graphics card or on the processor. Pick it in Settings > Transcription and install it.',
      'Dictation now lives on the island, on Windows and on the Mac: a microphone while it is on, and your voice, cancel and send while you speak.',
      'The side panel of an agent draws the commit graph of its repository: branches, merges, tags and where each one points.',
      'If you had the dictation pill on, the island turns on in its place. Linux, which has no island, keeps the pill.',
    ],
    'pt-BR': [
      'O ditado tem um novo motor principal, o Cohere Transcribe 2 Nano: 14 idiomas, em qualquer placa de vídeo ou no processador. Escolha em Configurações > Transcrição e instale.',
      'O ditado agora fica na ilha, no Windows e no Mac: um microfone enquanto está ligado, e a sua voz, cancelar e enviar enquanto você fala.',
      'O painel lateral do agente desenha o gráfico de commits do repositório: branches, merges, tags e para onde cada um aponta.',
      'Se você usava a pílula do ditado, a ilha liga no lugar dela. O Linux, que não tem ilha, continua com a pílula.',
    ],
  },
  {
    version: '0.2.80',
    date: '2026-12-24',
    en: [
      'Claude and Codex agents open as a chat or as the terminal: flip between UI and CLI at any time, it is the same live agent.',
      'Permission requests show as a card in the chat, and older messages load as you scroll up.',
      'Subagents sit in a row above the chat, one tap away from their own conversation, even after they finish.',
      'The Map tab draws what an agent is doing: its subagents, the files it read and changed, and the merge.',
      'Flows: draw the steps and Octo runs them, with agents, bots, tests, conditions, your approval and the merge.',
      'Flows go back when a test fails, stop at your loop and spending limits, run on a schedule and pick up after a restart.',
    ],
    'pt-BR': [
      'Agentes Claude e Codex abrem como conversa ou como terminal: troque entre UI e CLI quando quiser, é o mesmo agente vivo.',
      'Pedidos de permissão aparecem como um cartão na conversa, e mensagens antigas carregam ao rolar para cima.',
      'Os subagentes ficam em uma linha acima da conversa, a um toque da conversa de cada um, mesmo depois de terminarem.',
      'A aba Mapa desenha o que o agente está fazendo: os subagentes, os arquivos que leu e mudou, e o merge.',
      'Fluxos: desenhe os passos e o Octo executa, com agentes, bots, testes, condições, a sua aprovação e o merge.',
      'Os fluxos voltam quando um teste falha, param nos seus limites de voltas e de gasto, rodam com horário marcado e continuam depois de reiniciar.',
    ],
  },
  {
    version: '0.2.79',
    date: '2026-12-18',
    en: [
      'When Claude blocks a connector tool such as posting on X, you can approve or deny the request even in folder-only mode.',
    ],
    'pt-BR': [
      'Quando o Claude bloqueia uma ferramenta de um conector, como publicar no X, você pode aprovar ou recusar o pedido mesmo no modo restrito à pasta.',
    ],
  },
  {
    version: '0.2.78',
    date: '2026-12-17',
    en: [
      'Octo picks the option in a Claude permission menu with a single key, and no longer types 1 into the message box.',
      'Text left in the message box is stashed before Octo answers, and a message you are still writing is left alone.',
      'A Claude agent whose subagent asks for permission shows as waiting for you, even after its own turn ended.',
      'Closing Octo really ends it with the dictation pill on, so dictation no longer pastes twice.',
    ],
    'pt-BR': [
      'O Octo escolhe a opção no menu de permissão do Claude com uma tecla só, e não digita mais 1 na caixa de mensagem.',
      'Texto esquecido na caixa de mensagem é guardado antes de o Octo responder, e uma mensagem que você ainda está escrevendo fica intacta.',
      'Um agente Claude cujo subagente pede permissão aparece esperando você, mesmo depois de o turno dele acabar.',
      'Fechar o Octo encerra de verdade com a bolinha do ditado ligada, então o ditado não cola mais duas vezes.',
    ],
  },
  {
    version: '0.2.77',
    date: '2026-12-17',
    en: [
      'Pairing a Windows computer no longer asks the firewall for administrator rights: the tunnel only makes outgoing connections.',
      'The task box grows with a long task instead of letting the text spill out.',
    ],
    'pt-BR': [
      'Parear um computador Windows não pede mais senha de administrador no firewall: o túnel só faz conexões de saída.',
      'A caixa de tarefa cresce com uma tarefa longa em vez de deixar o texto vazar para fora.',
    ],
  },
  {
    version: '0.2.76',
    date: '2026-12-17',
    en: [
      'Overview and Octo sit in the title bar above the sidebar, flat in its tone, and stack one under the other when it is collapsed.',
      'Dictation pastes the whole sentence at once, with no stray letters, and puts your clipboard back.',
      'X signs in with OAuth: give the Client ID of your X app once, then just log in.',
      'Edit with AI and describing a new bot open again.',
    ],
    'pt-BR': [
      'A Visão geral e o Octo ficam no topo, acima da barra lateral, na mesma cor dela, e um embaixo do outro quando ela está recolhida.',
      'O ditado cola a frase inteira de uma vez, sem letras soltas, e devolve o que estava na sua área de transferência.',
      'O X entra por OAuth: informe uma vez o Client ID do seu app do X e depois é só fazer login.',
      'Editar com IA e descrever um bot novo voltam a abrir.',
    ],
  },
  {
    version: '0.2.75',
    date: '2026-12-16',
    en: [
      'Overview and Octo live in the sidebar, and the tab strip holds only your agents.',
      'The overview header fits in one bar, with search, filters, sort and the three views.',
      'Board cards are compact and take the color of their column; the list groups by folder and the grid runs edge to edge.',
      'The task box fits in one row, with model, effort and options in a panel of their own.',
      'Docked on a side of the screen, the island stands up as a column.',
    ],
    'pt-BR': [
      'A Visão geral e o Octo ficam na barra lateral, e as abas do topo mostram só os seus agentes.',
      'O cabeçalho da Visão geral cabe em uma barra, com busca, filtros, ordem e as três visões.',
      'Os cards do Quadro ficam compactos e na cor da coluna; a Lista agrupa por pasta e a Grade vai de borda a borda.',
      'A caixa de tarefa cabe em uma linha, com modelo, esforço e opções num painel próprio.',
      'Presa num lado da tela, a ilha fica em pé, como uma coluna.',
    ],
  },
  {
    version: '0.2.74',
    date: '2026-12-16',
    en: [
      'Bots work inside their own chat: a run or a message is a quiet call of the agent, its answer lands in the chat, and no session opens among yours.',
      'A bot that asks before acting shows what it wants to do, and goes on as soon as you approve.',
      'Edit a bot with AI: say what to change and Octo proposes the new version for you to check.',
      'X joins the connectors.',
      'A working agent spins in the sidebar, and the bar under the window is gone.',
    ],
    'pt-BR': [
      'Os bots trabalham dentro da própria conversa: uma execução ou mensagem é uma chamada discreta do agente, a resposta chega na conversa e nenhuma sessão abre entre as suas.',
      'Um bot que pede antes de agir mostra o que quer fazer e segue assim que você aprova.',
      'Edite um bot com IA: diga o que mudar e o Octo propõe a nova versão para você conferir.',
      'O X entra nos conectores.',
      'Um agente trabalhando gira na barra lateral, e a barra embaixo da janela saiu.',
    ],
  },
  {
    version: '0.2.73',
    date: '2026-12-15',
    en: [
      'The island is as tall as your agents need: the cover of what plays grows and shrinks with the list, and its shadow no longer shows a square edge.',
      'The play, pause and skip buttons answer the pointer.',
      'Spotify, YouTube, Twitch and Chrome show their own logos, and a video in the browser shows the site it plays from.',
      'The Orchestrator speaks with the Octo O in its chat.',
    ],
    'pt-BR': [
      'A ilha tem a altura que seus agentes pedem: a capa do que toca cresce e encolhe com a lista, e a sombra não mostra mais uma borda quadrada.',
      'Os botões de tocar, pausar e pular reagem ao mouse.',
      'Spotify, YouTube, Twitch e Chrome mostram o próprio logo, e um vídeo no navegador mostra o site de onde toca.',
      'O Orquestrador fala com o O do Octo na conversa.',
    ],
  },
  {
    version: '0.2.72',
    date: '2026-12-14',
    en: [
      'The island fits its content: the pill no longer cuts at the edges, and while music plays the agents sit on the left with the player on the right.',
      'Menus and tooltips share one darker look across the app, and a sidebar menu no longer flashes another style as it closes.',
      'The Orchestrator shows the Octo O, turning while agents work.',
      'Switching to another device no longer flashes a dark empty screen.',
      'The curve of the open tab matches the rest of its outline, and the close button of a tab turns red under the pointer.',
    ],
    'pt-BR': [
      'A ilha cabe no conteúdo: a pílula não corta mais nas bordas, e com música tocando os agentes ficam à esquerda e o player à direita.',
      'Menus e dicas têm um só visual, mais escuro, no app inteiro, e o menu da sidebar não pisca outro estilo ao fechar.',
      'O Orquestrador mostra o O do Octo, girando enquanto os agentes trabalham.',
      'Trocar para outro dispositivo não pisca mais uma tela escura vazia.',
      'A curva da aba aberta tem a mesma cor do contorno, e o X de uma aba fica vermelho ao passar o mouse.',
    ],
  },
  {
    version: '0.2.71',
    date: '2026-12-14',
    en: [
      'A new sidebar: switch devices from the top, see what needs you, and right-click bots and sessions for their menus.',
      'The Octo page is now a hub with Overview, Chat, Decisions, Activity, Projects and Settings.',
      'The island plays your music: track, seek, volume and the audio source, next to the bots that wait for you.',
      'Cancel or send a dictation from the pill, or press Esc. A lock shows when it keeps listening.',
      'Follow a session on your iPhone in a Live Activity, and use Octo on Apple Watch and Wear OS.',
      'Gray is the default theme. Selecting text in an agent now lands on the rows under the pointer at any zoom.',
    ],
    'pt-BR': [
      'Sidebar nova: troque de dispositivo no topo, veja o que precisa de você e use o clique direito em bots e sessões.',
      'A página do Octo virou um hub com Visão geral, Conversa, Decisões, Atividade, Projetos e Ajustes.',
      'A ilha toca sua música: faixa, avanço, volume e a fonte de áudio, ao lado dos bots que esperam você.',
      'Cancele ou envie um ditado pela pílula, ou aperte Esc. Um cadeado aparece quando ela fica ouvindo.',
      'Acompanhe uma sessão no iPhone numa Atividade ao Vivo, e use o Octo no Apple Watch e no Wear OS.',
      'O Gray virou o tema padrão. Selecionar texto num agente agora pega as linhas sob o mouse em qualquer zoom.',
    ],
  },
  {
    version: '0.2.70',
    date: '2026-12-14',
    en: [
      'Receive agent alerts in your phone’s notification center, including when Octo is closed.',
    ],
    'pt-BR': [
      'Receba os alertas dos agentes na central de notificações do celular, inclusive com o Octo fechado.',
    ],
  },
  {
    version: '0.2.69',
    date: '2026-12-14',
    en: [
      'Connect GitHub with a personal access token. Octo stores it in your system keychain.',
    ],
    'pt-BR': [
      'Conecte o GitHub com um token de acesso pessoal. O Octo guarda o token no chaveiro do sistema.',
    ],
  },
  {
    version: '0.2.68',
    date: '2026-12-13',
    en: [
      'In the changes of an agent, click a line to leave a note on it, add a general observation and send them all to the agent as one task.',
      'The menu of a pull request can send its open review comments to the agent, which fixes them, runs the tests and pushes to the same branch.',
    ],
    'pt-BR': [
      'Nas mudanças de um agente, clique numa linha para deixar uma nota, escreva uma observação geral e mande tudo ao agente como uma tarefa só.',
      'O menu de um pull request manda os comentários de review em aberto para o agente, que corrige, roda os testes e faz push na mesma branch.',
    ],
  },
  {
    version: '0.2.67',
    date: '2026-12-12',
    en: [
      'The menu of a tab has Close all tabs, which closes every tab but the pinned ones.',
      'On the board, the project of each card is written in the color of the project.',
    ],
    'pt-BR': [
      'O menu de uma aba ganhou Fechar todas as abas, que fecha todas menos as fixadas.',
      'No quadro, o projeto de cada card vem na cor do projeto.',
    ],
  },
  {
    version: '0.2.66',
    date: '2026-12-11',
    en: [
      'Every agent card shows the branch its repository is on, for any code agent, not only the ones in a worktree.',
      'A card no longer writes its state, since the column already says it.',
      'The cards are tighter, with less padding and smaller parts, so more of them fit in a column.',
    ],
    'pt-BR': [
      'Todo card de agente mostra a branch em que o repositório está, para qualquer agente de código, não só os que estão num worktree.',
      'O card não escreve mais o estado, já que a coluna já diz isso.',
      'Os cards ficaram mais compactos, com menos margem e peças menores, e cabem mais em cada coluna.',
    ],
  },
  {
    version: '0.2.65',
    date: '2026-12-11',
    en: [
      'New agent cards on the board: the real icon of the agent, its name over its project, and the time on the corner.',
      'The branch and the tokens the agent spent sit side by side, and a worktree branch says so.',
      'The state is written out: Needs you, Working with the number of subagents, Done with tests ok, or Idle.',
      'Running subagents have a panel with one line each, and the changes are a green and red bar.',
      'A card that waits for you has one button to reply, and a finished one has Diff and Review and merge.',
      'The share of the 5h window left the cards, since the sidebar already shows it.',
    ],
    'pt-BR': [
      'Cards novos no quadro: o ícone real do agente, o nome sobre o projeto e o tempo no canto.',
      'A branch e os tokens que o agente gastou ficam lado a lado, e a branch de um worktree diz que é um worktree.',
      'O estado vem escrito: Precisa de você, Trabalhando com o número de subagentes, Terminou com testes ok ou Ocioso.',
      'Os subagentes em execução têm um painel com uma linha cada, e as mudanças viram uma barra verde e vermelha.',
      'O card que espera você tem um botão para responder, e o que terminou tem Diff e Revisar e mesclar.',
      'A parte da janela de 5h saiu dos cards, já que a barra lateral mostra isso.',
    ],
  },
  {
    version: '0.2.64',
    date: '2026-12-09',
    en: [
      'New tabs: the open tab joins the page below with rounded corners, on a darker title bar.',
      'Each agent tab shows the icon of its agent and its folder, and a bot tab shows its mascot.',
      'The shapes in a bot\'s appearance stay in place, and the outline marks the one you picked.',
      'Cleaner sidebar: Connectors and Spend sit together, the search button matches the other icons and the search field slides in.',
      'The plan warning badge left the cards and tabs, and the Tokens window left the sidebar: the costs are on the Spend page.',
    ],
    'pt-BR': [
      'Abas novas: a aba aberta se junta à página de baixo com cantos arredondados, numa barra de título mais escura.',
      'Cada aba de agente mostra o ícone do agente e a pasta, e a aba de um bot mostra o mascote dele.',
      'Os formatos na aparência do bot ficam no lugar, e o contorno marca o que você escolheu.',
      'Barra lateral mais limpa: Conectores e Gastos ficam juntos, o botão de busca segue os outros ícones e o campo de busca entra deslizando.',
      'O selo de uso do plano saiu dos cards e das abas, e a janela de Tokens saiu da barra lateral: os custos estão na página de Gastos.',
    ],
  },
  {
    version: '0.2.63',
    date: '2026-12-09',
    en: [
      'Bots: agents that run on their own on a schedule, by hand, from a webhook or from Telegram, each in its folder, with a daily spend cap and a history of every run.',
      'Start a bot from one of 15 ready templates, or describe it in one sentence and review the draft before saving. New bots start turned off.',
      'Groups: put several bots in one chat and mention them with @ to hand work from one to another.',
      'Connectors: sign in to GitHub, Linear, Sentry, Notion and more, and give their tools to your agents and bots. Secrets stay in the system keychain.',
      'A check script can skip a bot run when there is nothing new, so it costs nothing.',
      'Talk to your bots from Telegram, and approve or deny their requests with a button.',
      'Dictation can use a single key as its shortcut, like Ctrl or F8.',
      'Everything here also works from the phone and from the octo command line.',
    ],
    'pt-BR': [
      'Bots: agentes que rodam sozinhos por horário, à mão, por webhook ou pelo Telegram, cada um na sua pasta, com limite de gasto por dia e histórico de cada execução.',
      'Comece um bot por um de 15 modelos prontos, ou descreva o bot em uma frase e revise o rascunho antes de salvar. Bots novos começam desligados.',
      'Grupos: junte vários bots num chat e chame cada um com @ para passar o trabalho de um para outro.',
      'Conectores: entre no GitHub, Linear, Sentry, Notion e outros, e dê as ferramentas deles aos seus agentes e bots. Os segredos ficam no cofre do sistema.',
      'Um script de checagem pode pular a execução de um bot quando não há nada novo, sem custo.',
      'Fale com seus bots pelo Telegram, e aprove ou negue os pedidos deles com um botão.',
      'O ditado aceita uma tecla só como atalho, como o Ctrl ou o F8.',
      'Tudo isso também funciona pelo celular e pela linha de comando octo.',
    ],
  },
  {
    version: '0.2.62',
    date: '2026-12-08',
    en: [
      'A collapsed agent panel now closes all the way: the terminal takes the whole width, with only the button left to open it again.',
      'That button has its own background, so it is easy to find over the terminal and over the open panel.',
      'The dictation pill no longer cuts the Octo mark or the text while it transcribes.',
    ],
    'pt-BR': [
      'O painel do agente recolhido agora fecha por inteiro: o terminal ocupa a largura toda, e só fica o botão para abrir de novo.',
      'Esse botão ganhou fundo próprio, então é fácil de achar em cima do terminal e do painel aberto.',
      'A pílula de ditado não corta mais a marca do Octo nem o texto enquanto transcreve.',
    ],
  },
  {
    version: '0.2.61',
    date: '2026-12-08',
    en: [
      'A cleaner agent screen: the message box under the terminal and the hint bar at the bottom are gone, so the terminal takes the whole height.',
      'The button that collapses the agent panel now sits on the panel itself, and stays in a thin rail on the right when the panel is closed.',
    ],
    'pt-BR': [
      'Uma tela de agente mais limpa: a caixa de mensagem embaixo do terminal e a barra de dicas no rodapé saíram, e o terminal ocupa a altura toda.',
      'O botão que recolhe o painel do agente agora fica no próprio painel, e continua numa faixa fina à direita quando o painel está fechado.',
    ],
  },
  {
    version: '0.2.60',
    date: '2026-12-07',
    en: [
      'Dictation no longer freezes Octo: the model and the shortcut live only in their own process, and turning transcription on or off happens in the background.',
      'Hold the shortcut to dictate while it is held, or tap it twice to keep dictating hands-free until the next tap. Set any shortcut in a window that shows the keys you press as real keycaps.',
      'The pill on the screen is a small Octo circle while idle and grows with live bars that follow your voice. Drag it and it snaps to a corner or the middle of an edge.',
      'Settings for dictation: the models follow the engine, the microphone is a list of your devices with a live level next to it, you can pick more than one language, and every transcription in the history can be copied.',
      'Automatic now falls back to the processor when the graphics card is missing a CUDA library, silence is skipped instead of hanging, and the Defender exclusion no longer reports an error after you choose Yes.',
      'The orchestrator buttons in the sidebar sit in a two-by-two grid.',
    ],
    'pt-BR': [
      'Ditar não trava mais o Octo: o modelo e o atalho ficam só no processo deles, e ligar ou desligar a transcrição acontece em segundo plano.',
      'Segure o atalho para ditar enquanto segura, ou toque duas vezes para continuar ditando sem as mãos até o próximo toque. Defina qualquer atalho numa janela que mostra as teclas apertadas como keycaps de verdade.',
      'A pílula na tela é um pequeno círculo do Octo em repouso e cresce com barras ao vivo que seguem a sua voz. Arraste e ela gruda num canto ou no meio de uma borda.',
      'Configurações do ditado: os modelos seguem o motor, o microfone é uma lista dos seus aparelhos com o nível ao vivo ao lado, dá para escolher mais de um idioma, e cada transcrição do histórico pode ser copiada.',
      'O Automático agora usa o processador quando falta uma biblioteca CUDA na placa de vídeo, o silêncio é pulado em vez de travar, e a exclusão do Defender não mostra mais erro depois de você escolher Sim.',
      'Os botões do orquestrador na barra lateral ficam numa grade de dois por dois.',
    ],
  },
  {
    version: '0.2.59',
    date: '2026-12-07',
    en: [
      'Dictate with your microphone: a free, local transcription you turn on in Settings. Faster Whisper or whisper.cpp, on the graphics card or the processor, a shortcut to start and stop, your choice of model and microphone, and a history. It runs in a separate process and types where your cursor is.',
      'The sort on the overview is now a menu that matches the Filters and Focus buttons next to it.',
      'On Windows, Octo can add the folders it uses to the Windows Defender exclusions, from a prompt the first time and from Settings, so scans do not slow its agents down.',
    ],
    'pt-BR': [
      'Dite com o microfone: uma transcrição local e de graça que você liga em Configurações. Faster Whisper ou whisper.cpp, na placa de vídeo ou no processador, um atalho para começar e parar, o modelo e o microfone à sua escolha, e um histórico. Roda num processo separado e digita onde o cursor está.',
      'O ordenar da visão geral agora é um menu no padrão dos botões Filtros e Foco ao lado dele.',
      'No Windows, o Octo pode adicionar as pastas que usa às exclusões do Windows Defender, por um aviso na primeira vez e em Configurações, para as verificações não deixarem os agentes lentos.',
    ],
  },
  {
    version: '0.2.58',
    date: '2026-12-07',
    en: [
      'Folded, the plan usage in the sidebar shows only the icon of each provider with its usage rings. Hover one to see its numbers, or open it to see every card.',
    ],
    'pt-BR': [
      'Recolhido, o uso do plano na barra lateral mostra só o ícone de cada provedor com os anéis de consumo. Passe o mouse num deles para ver os números ou abra para ver todos os cards.',
    ],
  },
  {
    version: '0.2.57',
    date: '2026-12-06',
    en: [
      'Filter every view from one bar: type words or use is:, agent:, project:, has:worktree, tests:fail, usage:>80% and more, sort the agents, and save the result as a view in the sidebar that also reaches your phone.',
      'Focus: only the agents in the current filter or view alert you for a while. Questions and approvals from any agent always get through.',
      'Queue messages for an agent while it works; Octo sends the next one when its turn ends and you are not typing.',
      'Mute the alerts of an agent, a project or a device, for an hour, until tomorrow or for good.',
      'When a plan is running out, continue the task in another logged-in agent in the same worktree, by hand or automatically.',
      'Open a pull request from an agent\'s worktree: review the files, title and description first, then follow its checks on the card. Failing checks alert you.',
      'Scheduled routines run an agent in a new worktree daily, on chosen weekdays or every few hours, run your trusted tests at the end and alert you only when something fails.',
      'See how many tokens each agent, project and day used, the share of the 5-hour window and the cache hit rate per model.',
      'Search what agents said and did from the filter bar, and open the agent right at that line. Use text:"..." to filter by it.',
      'Save agent profiles with kind, model, effort and starting instructions, pick one when you start an agent, or race profiles with /race @Reviewer @Tests.',
      'Deleted agents and sessions stay in a trash for 7 days with their worktrees and history, so you can undo or restore them.',
    ],
    'pt-BR': [
      'Filtre todas as vistas por uma barra só: digite palavras ou use is:, agent:, project:, has:worktree, tests:fail, usage:>80% e mais, ordene os agentes e salve o resultado como uma vista na barra lateral, que também chega ao celular.',
      'Foco: por um tempo, só os agentes do filtro ou da vista atual chamam você. Perguntas e aprovações de qualquer agente sempre passam.',
      'Deixe mensagens na fila de um agente enquanto ele trabalha; o Octo envia a próxima quando o turno acaba e você não está digitando.',
      'Silencie os alertas de um agente, de um projeto ou de um aparelho, por uma hora, até amanhã ou de vez.',
      'Quando um plano está acabando, continue a tarefa em outro agente logado no mesmo worktree, à mão ou automaticamente.',
      'Abra um pull request a partir do worktree de um agente: revise antes os arquivos, o título e a descrição e depois acompanhe as verificações no card. Verificações falhando avisam você.',
      'Rotinas agendadas rodam um agente num worktree novo todo dia, em dias da semana escolhidos ou a cada algumas horas, rodam os testes confiáveis no fim e só chamam você quando algo falha.',
      'Veja quantos tokens cada agente, projeto e dia usou, a parte da janela de 5 horas e a taxa de acerto do cache por modelo.',
      'Busque o que os agentes disseram e fizeram pela barra de filtro e abra o agente direto naquela linha. Use text:"..." para filtrar por isso.',
      'Salve perfis de agente com tipo, modelo, esforço e instruções iniciais, escolha um ao iniciar um agente ou faça corridas entre perfis com /race @Reviewer @Tests.',
      'Agentes e sessões apagados ficam numa lixeira por 7 dias com seus worktrees e histórico, para você desfazer ou restaurar.',
    ],
  },
  {
    version: '0.2.56',
    date: '2026-12-04',
    en: [
      'The CPU and memory of your computer, live: two rings right of the Octo name in the sidebar and in the island, updated every second in the same green, yellow and red as the plan usage.',
    ],
    'pt-BR': [
      'A CPU e a memória do seu computador em tempo real: dois anéis à direita do nome Octo na barra lateral e na ilha, atualizados a cada segundo no mesmo verde, amarelo e vermelho do uso do plano.',
    ],
  },
  {
    version: '0.2.55',
    date: '2026-12-02',
    en: [
      'Pick the reasoning effort a new agent starts with, right after its model in the task box. The levels come from the model chosen, Low to Max in Claude Code and Low to Ultra in Codex, and each agent remembers its own.',
      'Tooltips, menus, the commit preview and the flyouts of the collapsed sidebar open right next to what they belong to at any zoom of the interface.',
      'The weekly plan usage also shows the day and time it resets, under the countdown.',
      'The engine chip on the Octo screen shows the icons of the engines, as in engine (Claude) then (Codex).',
      'Load older keeps the activity of Octo where it was instead of jumping back to the top.',
      'The Projects screen of Octo filters by session.',
      'What Octo did right before the app closed is no longer lost from its activity.',
    ],
    'pt-BR': [
      'Escolha o esforço de raciocínio com que um agente novo começa, logo depois do modelo na caixa de tarefa. Os níveis vêm do modelo escolhido, de Low a Max no Claude Code e de Low a Ultra no Codex, e cada agente lembra o seu.',
      'Dicas, menus, a prévia do commit e os painéis da barra lateral recolhida abrem bem junto do que descrevem em qualquer zoom da interface.',
      'O uso semanal do plano também mostra o dia e a hora em que renova, abaixo da contagem.',
      'O chip do motor na tela do Octo mostra os ícones dos motores, como em motor (Claude) depois (Codex).',
      'Carregar anteriores mantém a atividade do Octo onde estava, sem voltar para o topo.',
      'A tela de Projetos do Octo filtra por sessão.',
      'O que o Octo fez logo antes de o app fechar não se perde mais da atividade.',
    ],
  },
  {
    version: '0.2.54',
    date: '2026-11-27',
    en: [
      'Octo keeps Codex marked as working until it finishes or asks for input, even when earlier questions are still visible in the terminal.',
      'Octo submits the initial Codex task as a separate action from pasting it. Allow it sends the suggested reply when Codex ended its turn with a question.',
    ],
    'pt-BR': [
      'O Octo mantém o Codex em andamento até ele terminar ou pedir uma resposta, mesmo quando perguntas anteriores ainda estão visíveis no terminal.',
      'O Octo cola e confirma a tarefa inicial do Codex em etapas distintas. Permitir envia a resposta sugerida quando o Codex terminou o turno com uma pergunta.',
    ],
  },
  {
    version: '0.2.53',
    date: '2026-11-26',
    en: [
      'Drag the Dynamic Island by its pill or header to dock it along any screen edge. It expands inward and remembers its position when Octo reopens.',
      'The island now shows plan usage as rings around each provider icon, both in the pill and beside Octo in the expanded header.',
      'Dragging recovers when the page reloads or the mouse is released, keeps the notch when returned to the top centre, and follows the scale of each monitor.',
    ],
    'pt-BR': [
      'Arraste o Dynamic Island pela pílula ou pelo cabeçalho para encaixá-lo em qualquer borda da tela. Ele expande para dentro e lembra a posição quando o Octo reabre.',
      'A ilha agora mostra o consumo do plano em anéis ao redor do ícone de cada provedor, tanto na pílula quanto ao lado do Octo no cabeçalho expandido.',
      'O arrasto se recupera quando a página recarrega ou o mouse é solto, mantém o notch ao voltar ao topo central e acompanha a escala de cada monitor.',
    ],
  },
  {
    version: '0.2.52',
    date: '2026-11-25',
    en: [
      'On a Mac, Octo now installs itself in Applications: opened from Downloads, or from wherever the zip was unpacked, it copies itself there and reopens, so it updates on its own from then on. Before, macOS ran it from a read-only copy and every new version had to be downloaded by hand.',
      'The Mac has a single download, Octo-macos.zip, with one app for Apple Silicon and Intel.',
    ],
    'pt-BR': [
      'No Mac, o Octo agora se instala sozinho em Aplicativos: aberto de Downloads, ou de onde o zip foi descompactado, ele se copia para lá e reabre, e daí em diante se atualiza sozinho. Antes, o macOS o rodava de uma cópia somente leitura e cada versão nova tinha de ser baixada à mão.',
      'O Mac tem um único download, Octo-macos.zip, com um app só para Apple Silicon e Intel.',
    ],
  },
  {
    version: '0.2.51',
    date: '2026-11-24',
    en: [
      'An agent you start inside a terminal now survives a restart of the computer: when Octo recovers the terminal, Claude, Codex or any other agent typed into it comes back on the same conversation, with the options you started it with.',
      'This also covers an agent started from the task box of a terminal, which used to open a new, empty conversation after a restart.',
    ],
    'pt-BR': [
      'Um agente iniciado dentro de um terminal agora sobrevive ao reinício do computador: quando o Octo recupera o terminal, o Claude, o Codex ou qualquer outro agente digitado nele volta na mesma conversa, com as opções com que você o iniciou.',
      'Isso vale também para o agente iniciado pela caixa de tarefa de um terminal, que antes abria uma conversa nova e vazia depois de um reinício.',
    ],
  },
  {
    version: '0.2.50',
    date: '2026-11-23',
    en: [
      'Octo decides again on computers where an ANTHROPIC_API_KEY that no longer works is set: when Claude refuses that key, Octo asks it again with your claude.ai login and keeps the key out from then on.',
      'When an engine gives no reply, Octo now says whether it did not answer in time, could not start, or printed something it could not read, instead of only "did not answer".',
    ],
    'pt-BR': [
      'O Octo volta a decidir nos computadores com uma ANTHROPIC_API_KEY que não vale mais: quando o Claude recusa essa chave, o Octo pergunta de novo com o seu login do claude.ai e deixa a chave de fora dali em diante.',
      'Quando um motor não responde, o Octo agora diz se ele não respondeu a tempo, não conseguiu iniciar ou mostrou algo que não deu para ler, em vez de só "did not answer".',
    ],
  },
  {
    version: '0.2.49',
    date: '2026-11-23',
    en: [
      'The title bar always keeps a free strip to drag the window by, however many tabs are open: before the window buttons on Windows, and right after the traffic lights on a Mac.',
      'Drag an agent up or down inside its session in the sidebar to put the agents in the order you want. Dropping it on another session still moves it there.',
      'Octo now sums up in a few words what each agent said and why it decided what it did, in the panel beside the chat, in the decisions and in the activity, instead of showing the raw output of the agent.',
      'The panel beside the chat of Octo can be folded from the button at the top right and resized by dragging its edge, like the panel of an agent.',
    ],
    'pt-BR': [
      'A barra de título sempre deixa uma faixa livre para arrastar a janela, não importa quantas abas estejam abertas: antes dos botões da janela no Windows e logo depois dos semáforos no Mac.',
      'Arraste um agente para cima ou para baixo dentro da sessão na barra lateral para deixar os agentes na ordem que quiser. Soltar em outra sessão continua movendo para lá.',
      'O Octo agora resume em poucas palavras o que cada agente disse e por que decidiu o que decidiu, no painel ao lado do chat, nas decisões e na atividade, em vez de mostrar a saída crua do agente.',
      'O painel ao lado do chat do Octo pode ser recolhido pelo botão no canto superior direito e redimensionado arrastando a borda, como o painel de um agente.',
    ],
  },
  {
    version: '0.2.48',
    date: '2026-11-23',
    en: [
      'Pair phone no longer keeps loading for minutes when Octo needs a new tunnel. The code used to wait until this computer itself could look up the new tunnel, and a "not found" it had cached a moment too early held it back; now it shows as soon as Cloudflare publishes the tunnel.',
    ],
    'pt-BR': [
      'Parear celular não fica mais carregando por minutos quando o Octo precisa de um túnel novo. O código esperava até este computador conseguir encontrar o túnel novo, e um "não encontrado" guardado cedo demais o segurava; agora ele aparece assim que a Cloudflare publica o túnel.',
    ],
  },
  {
    version: '0.2.47',
    date: '2026-11-22',
    en: [
      'A paired phone stays paired when the computer restarts. The code in Pair phone now carries a fixed address of this computer, so restarting it, or turning phone access off and on, no longer asks for a new scan: the phone reconnects by itself.',
      'The address is random, made on this computer and locked to a secret only it has, so nobody else can take it or be given the same one. It only points the phone to the tunnel: everything still travels straight through Cloudflare, end-to-end encrypted, never through an Octo server.',
      'A phone you already paired is told the fixed address by a notification the first time this version runs. If that notification is gone, scan the code once more and it is the last time. A device added by link in Devices needs its new link pasted once, for the same reason.',
    ],
    'pt-BR': [
      'O celular pareado continua pareado quando o computador reinicia. O código em Parear celular agora leva um endereço fixo deste computador, então reiniciar, ou desligar e ligar o acesso pelo celular, não pede mais um novo escaneamento: o celular reconecta sozinho.',
      'O endereço é aleatório, criado neste computador e preso a um segredo que só ele tem, então ninguém consegue tomá-lo nem receber um igual. Ele só aponta o celular para o túnel: tudo continua indo direto pela Cloudflare, criptografado de ponta a ponta, nunca por um servidor do Octo.',
      'Um celular que você já pareou recebe o endereço fixo por uma notificação na primeira vez que esta versão roda. Se essa notificação se perdeu, escaneie o código mais uma vez e será a última. Um dispositivo adicionado por link em Dispositivos precisa do link novo colado uma vez, pelo mesmo motivo.',
    ],
  },
  {
    version: '0.2.46',
    date: '2026-11-21',
    en: [
      'Devices takes Linux servers over SSH: Add a device > SSH server, with the host, the port, the user and, if the server asks, the password. Agents run there with what is installed on the server, and it works like any other device.',
      'On the first connection Octo downloads its server (one file, about 8 MB) into ~/.octo/bin on that machine, checks its SHA-256 and runs it as your user. No sudo, nothing outside your home folder. Linux x86_64 and arm64.',
      'The password is never saved: it stays in memory and Octo asks again after it restarts. With an SSH key or agent it never asks. A connection that drops comes back by itself, and the agents keep running meanwhile.',
    ],
    'pt-BR': [
      'Dispositivos aceita servidores Linux por SSH: Adicionar dispositivo > Servidor SSH, com o host, a porta, o usuário e, se o servidor pedir, a senha. Os agentes rodam lá com o que está instalado no servidor, e ele funciona como qualquer outro dispositivo.',
      'Na primeira conexão o Octo baixa o servidor dele (um arquivo, cerca de 8 MB) em ~/.octo/bin naquela máquina, confere o SHA-256 e executa como o seu usuário. Sem sudo, nada fora da sua pasta pessoal. Linux x86_64 e arm64.',
      'A senha nunca é salva: fica na memória e o Octo pede de novo depois de reiniciar. Com chave SSH ou agente ele nem pergunta. Uma conexão que cai volta sozinha, e os agentes continuam rodando enquanto isso.',
    ],
  },
  {
    version: '0.2.45',
    date: '2026-11-21',
    en: [
      'The sidebar has Devices, below the sessions: add another computer running Octo and work on it from this window. Add a device takes the pairing link the other Octo shows in Pair phone, the same one the phone uses, end-to-end encrypted.',
      'Click a device and the whole window goes there: its sessions, board, task box, folders and the terminal of each agent. This computer brings you back. Each device shows whether it is live and how many agents are waiting for you.',
      'Right click a device to rename it, paste a new link or forget it. If the other Octo restarted its tunnel, pasting the new link updates the same device.',
    ],
    'pt-BR': [
      'A barra lateral tem Dispositivos, abaixo das sessões: adicione outro computador com o Octo e trabalhe nele a partir desta janela. Adicionar dispositivo recebe o link de pareamento que o outro Octo mostra em Parear celular, o mesmo do celular, criptografado de ponta a ponta.',
      'Clique num dispositivo e a janela inteira vai para lá: as sessões, o quadro, a caixa de tarefa, as pastas e o terminal de cada agente. Este computador traz você de volta. Cada dispositivo mostra se está no ar e quantos agentes esperam você.',
      'Clique com o botão direito num dispositivo para renomear, colar um link novo ou esquecer. Se o outro Octo reiniciou o túnel, colar o link novo atualiza o mesmo dispositivo.',
    ],
  },
  {
    version: '0.2.44',
    date: '2026-11-18',
    en: [
      'Settings > Appearance has Island on the screen: a small pill on the top edge of the screen, above every window, on Windows and on the Mac. It shows how many agents are working, done or waiting for you, in the theme and the accent color of the app.',
      'Rest the mouse on the island and it opens into a small panel with the agents of each project, what each one is doing and for how long. Move the mouse away and it closes. A click on an agent opens it in Octo.',
    ],
    'pt-BR': [
      'Configurações > Aparência tem a Ilha na tela: uma pílula pequena na borda de cima da tela, sobre qualquer janela, no Windows e no Mac. Ela mostra quantos agentes estão trabalhando, terminaram ou esperam você, no tema e na cor de destaque do app.',
      'Deixe o mouse sobre a ilha e ela se abre num painel pequeno com os agentes de cada projeto, o que cada um está fazendo e há quanto tempo. Tire o mouse e ela fecha. Um clique num agente abre ele no Octo.',
    ],
  },
  {
    version: '0.2.43',
    date: '2026-11-18',
    en: [
      'Settings > Appearance has Kai in the sidebar: turn it on and the animated Kai takes the place of the Octo mark in any theme.',
      'Kai takes the accent color you pick, in the sidebar, the empty board and the states, so you can have a Kai in any color.',
      'The plan usage stays at the bottom of the sidebar while the sessions scroll, and Chat, Decisions, Activity and Projects stay as icons when the sidebar is collapsed.',
      'Ctrl = and Ctrl - zoom the Octo window from the overview, Ctrl 0 goes back to the default size; with an agent open they zoom the terminal instead. On a Mac use Cmd. Each size is remembered.',
    ],
    'pt-BR': [
      'Configurações > Aparência tem o Kai na barra lateral: ligue e o Kai animado toma o lugar da marca do Octo em qualquer tema.',
      'O Kai usa a cor de destaque que você escolher, na barra lateral, no quadro vazio e nos estados, então dá para ter o Kai em qualquer cor.',
      'O uso do plano fica no fim da barra lateral enquanto as sessões rolam, e Conversa, Decisões, Atividade e Projetos continuam como ícones quando a barra está recolhida.',
      'Ctrl = e Ctrl - ampliam e reduzem a janela do Octo na visão geral, Ctrl 0 volta ao tamanho padrão; com um agente aberto eles ampliam o terminal. No Mac use Cmd. Cada tamanho é lembrado.',
    ],
  },
  {
    version: '0.2.42',
    date: '2026-11-17',
    en: [
      "Any code agent you have installed can be Octo's engine, primary or secondary: Claude, Codex, Kilo, OpenCode, Antigravity, Grok, Qwen, Kimi, Pi or Cursor. Each one thinks in a turn of its own, out of sight, on the plan you already have.",
    ],
    'pt-BR': [
      'Qualquer code agent instalado pode ser o motor do Octo, principal ou secundário: Claude, Codex, Kilo, OpenCode, Antigravity, Grok, Qwen, Kimi, Pi ou Cursor. Cada um pensa num turno à parte, fora da tela, no plano que você já tem.',
    ],
  },
  {
    version: '0.2.41',
    date: '2026-11-14',
    en: [
      'Octo follows every agent to the end of its work. An agent that ended its turn on a question, a pending item or a blocker used to sit in the done column until you asked Octo to look; now Octo reads what it said by itself, answers it and tells you in the chat. An agent that really finished is logged in Activity.',
      'Bypass decides everything, in the chat too. Octo no longer stops to ask you to confirm, approve or choose in that mode: it acts and says what it assumed.',
      "Pick the model of Octo's engine from a list instead of typing its name.",
      "Octo's default instructions say how it works, how it decides and what needs care. A file you never changed is brought up to date; one you wrote in is left alone.",
      'A message Octo sends to an agent arrives as one paste, with its lines, and the chat shows when the line it displays was shortened.',
    ],
    'pt-BR': [
      'O Octo acompanha cada agente até o fim do trabalho. Um agente que encerrava o turno com uma pergunta, uma pendência ou um bloqueio ficava na coluna de terminados até você pedir para o Octo olhar; agora o Octo lê sozinho o que ele disse, responde e te conta no chat. O agente que terminou de verdade fica registrado na Atividade.',
      'O Bypass decide tudo, no chat também. Nesse modo o Octo não para mais para pedir que você confirme, aprove ou escolha: ele age e diz o que assumiu.',
      'Escolha o modelo do motor do Octo numa lista, em vez de digitar o nome.',
      'As instruções padrão do Octo dizem como ele trabalha, como decide e o que pede cuidado. O arquivo que você nunca alterou é atualizado; o que você editou fica como está.',
      'A mensagem que o Octo manda a um agente chega como uma colagem só, com as linhas, e o chat mostra quando a linha exibida foi encurtada.',
    ],
  },
  {
    version: '0.2.40',
    date: '2026-11-14',
    en: [
      'Octo starts the agents it says it starts. It used to put them in a session that no longer existed and still say they were starting; now each start shows what really happened, with the agent, its folder and its session, or why it could not.',
      'Ask Octo for a model when it starts an agent, such as "claude on fable", and let it restart, remove and rename agents too.',
      'The phone stays paired when the computer comes back at a new address. After the computer was off for a while the phone needed the code scanned again; now Octo sends the new address in a notification and the phone moves there by itself, once the computer proves it holds the pairing key. Needs the next version of the phone app.',
    ],
    'pt-BR': [
      'O Octo inicia os agentes que ele diz que inicia. Antes ele os colocava numa sessão que não existia mais e ainda dizia que estavam iniciando; agora cada início mostra o que de fato aconteceu, com o agente, a pasta e a sessão, ou por que não deu.',
      'Peça um modelo ao Octo quando ele iniciar um agente, como "claude no fable", e deixe ele reiniciar, remover e renomear agentes também.',
      'O celular continua pareado quando o computador volta com um endereço novo. Depois de o computador ficar desligado por um tempo, era preciso escanear o código de novo; agora o Octo manda o endereço novo numa notificação e o celular passa para ele sozinho, assim que o computador prova que tem a chave de pareamento. Precisa da próxima versão do app do celular.',
    ],
  },
  {
    version: '0.2.39',
    date: '2026-11-13',
    en: [
      'Octo can answer your agents for you. Turn it on in the new Octo tab: when an agent stops to ask something, Octo reads the question, thinks with an agent you already have (claude or codex) and answers it, or leaves it for you with what it would say.',
      'Three modes, for everything or per project: Observe only reports, Moderate answers what the task and your rules settle, Bypass answers everything with no limits.',
      'Chat with Octo about everything that is running, and let it message, answer, stop or start agents. Its rules live in Markdown, one file for everything and one per project.',
      'It is off until you turn it on, and then it stays light: no engine keeps running, it only starts while a question is being judged.',
      'The Octo tab comes first, so alt+1 now opens it. The next version of the phone app brings Octo and attachments on launch.',
    ],
    'pt-BR': [
      'O Octo pode responder os seus agentes por você. Ligue na nova aba Octo: quando um agente para para perguntar algo, o Octo lê a pergunta, pensa com um agente que você já tem (claude ou codex) e responde, ou deixa para você com o que ele diria.',
      'Três modos, para tudo ou por projeto: Observe só relata, Moderate responde o que a tarefa e as suas regras resolvem, Bypass responde tudo, sem limites.',
      'Converse com o Octo sobre tudo o que está rodando, e deixe que ele mande mensagens, responda, pare ou inicie agentes. As regras dele ficam em Markdown, um arquivo para tudo e um por projeto.',
      'Ele fica desligado até você ligar, e continua leve: nenhum motor fica rodando, ele só inicia enquanto uma pergunta é avaliada.',
      'A aba Octo vem primeiro, então alt+1 agora abre ela. A próxima versão do app do celular traz o Octo e anexos no lançamento.',
    ],
  },
  {
    version: '0.2.38',
    date: '2026-11-13',
    en: [
      'A running agent takes files and images like in any terminal: drop files on its terminal and their paths are typed, and paste a copied image with ctrl+v to hand it to the agent.',
    ],
    'pt-BR': [
      'Um agente rodando recebe arquivos e imagens como em qualquer terminal: solte arquivos sobre o terminal dele e os caminhos são digitados, e cole uma imagem copiada com ctrl+v para entregá-la ao agente.',
    ],
  },
  {
    version: '0.2.37',
    date: '2026-11-12',
    en: [
      'Attach files of any kind to a task: the paperclip in the task box opens the file dialog, and files dropped on the window are attached too. The agent gets the task with the path of each file, up to 20 per task.',
      'Cursor CLI is a new agent: pick cursor in the task box. Octo shows when it is working, waiting for you or done, reopens its chat after a restart and can install it for you in Settings.',
    ],
    'pt-BR': [
      'Anexe arquivos de qualquer tipo à tarefa: o clipe da caixa de tarefa abre o diálogo de arquivos, e arquivos soltos na janela também são anexados. O agente recebe a tarefa com o caminho de cada arquivo, até 20 por tarefa.',
      'O Cursor CLI é um agente novo: escolha cursor na caixa de tarefa. O Octo mostra quando ele está trabalhando, esperando você ou concluiu, reabre a conversa dele depois de um reinício e pode instalá-lo para você nas Configurações.',
    ],
  },
  {
    version: '0.2.36',
    date: '2026-11-12',
    en: [
      'A paired phone can read a Claude agent as a conversation: what you asked, what Claude said and each step with its result. It needs the next version of the Octo phone app.',
    ],
    'pt-BR': [
      'O celular pareado pode ler um agente Claude como uma conversa: o que você pediu, o que o Claude disse e cada passo com o resultado. Precisa da próxima versão do app do Octo no celular.',
    ],
  },
  {
    version: '0.2.35',
    date: '2026-11-11',
    en: [
      'Octo has a new look: black with an aqua accent and the O as its icon. The look you knew is still there as the Old theme, in Settings > Appearance.',
      'Pick your own accent color in Settings > Appearance: presets, a hue slider, RGB or a hex. Buttons, the cursor and the O follow it.',
      'A bar under the window counts your agents, the ones working and the ones waiting for you, with plan usage, the phone and the version one click away.',
      'The terminal of an agent runs edge to edge, under a strip with the agent, its model, its branch and how long it has been alive.',
      'Pairing a phone is a small dialog until there is a code to show.',
    ],
    'pt-BR': [
      'O Octo está de visual novo: preto com destaque verde-água e o O como ícone. O visual que você conhecia continua como o tema Antigo, em Configurações > Aparência.',
      'Escolha a sua cor de destaque em Configurações > Aparência: predefinidas, matiz, RGB ou hex. Botões, cursor e o O acompanham.',
      'Uma barra embaixo da janela conta os agentes, os que estão trabalhando e os que esperam por você, com o uso dos planos, o celular e a versão a um clique.',
      'O terminal do agente vai de ponta a ponta, sob uma faixa com o agente, o modelo, a branch e há quanto tempo ele está vivo.',
      'Parear o celular é um diálogo pequeno até existir um código para mostrar.',
    ],
  },
  {
    version: '0.2.34',
    date: '2026-11-10',
    en: [
      'The folder picker has a New folder button (Ctrl+Shift+N): name it and it is made inside the folder you are looking at, already picked so the agents can start there.',
    ],
    'pt-BR': [
      'O seletor de pastas ganhou o botão Nova pasta (Ctrl+Shift+N): dê um nome e ela é criada dentro da pasta que você está vendo, já selecionada para os agentes começarem nela.',
    ],
  },
  {
    version: '0.2.33',
    date: '2026-11-10',
    en: [
      'If you allow notifications in the Octo app on your phone, it tells you when an agent finishes or waits for you, even with the app closed.',
      'Qwen Code agents show the Qwen logo in the sidebar.',
    ],
    'pt-BR': [
      'Se você permitir notificações no app do Octo no celular, ele avisa quando um agente termina ou espera por você, mesmo com o app fechado.',
      'Agentes do Qwen Code mostram o logo do Qwen na barra lateral.',
    ],
  },
  {
    version: '0.2.32',
    date: '2026-11-09',
    en: [
      'With the sidebar collapsed, hover a usage ring to see the percentage of each window of that agent, right beside it.',
      'Sessions stay in the collapsed sidebar: hover one to see how many agents it has and click any of them to open it.',
    ],
    'pt-BR': [
      'Com a barra lateral recolhida, passe o mouse num anel de consumo para ver a porcentagem de cada janela daquele agente, logo ao lado.',
      'As sessões continuam na barra lateral recolhida: passe o mouse numa delas para ver quantos agentes ela tem e clique em qualquer um para abri-lo.',
    ],
  },
  {
    version: '0.2.31',
    date: '2026-11-09',
    en: [
      'On macOS the subagents of an agent show again: Octo also follows the work Claude Code runs in the background under it.',
    ],
    'pt-BR': [
      'No macOS os subagentes de um agente voltam a aparecer: o Octo também acompanha o trabalho que o Claude Code roda em segundo plano dentro dele.',
    ],
  },
  {
    version: '0.2.30',
    date: '2026-11-09',
    en: [
      'Pick the model a new agent starts with, right next to the agent: the models Claude Code and Codex offer, remembered for each agent.',
    ],
    'pt-BR': [
      'Escolha o modelo com que o agente novo começa, logo ao lado do agente: os modelos que o Claude Code e o Codex oferecem, lembrados para cada agente.',
    ],
  },
  {
    version: '0.2.29',
    date: '2026-11-09',
    en: [
      'An agent that finished its reply but still runs a shell, a monitor or subagents now stays working until they end, instead of showing as done or idle.',
    ],
    'pt-BR': [
      'Um agente que terminou a resposta mas ainda tem um shell, um monitor ou subagentes rodando agora continua trabalhando até eles acabarem, em vez de aparecer como concluído ou ocioso.',
    ],
  },
  {
    version: '0.2.28',
    date: '2026-11-09',
    en: [
      'Octo no longer keeps a copy of every version it ran: the old ones are removed when it opens, freeing hundreds of MB.',
    ],
    'pt-BR': [
      'O Octo não guarda mais uma cópia de cada versão que já rodou: as antigas são apagadas ao abrir, liberando centenas de MB.',
    ],
  },
  {
    version: '0.2.27',
    date: '2026-11-08',
    en: [
      'Octo has a new icon: smooth app corners, a bigger prompt and a bigger Kai peeking from the corner.',
    ],
    'pt-BR': [
      'O Octo ganhou ícone novo: cantos lisos de app, um prompt maior e um Kai maior espiando pelo canto.',
    ],
  },
  {
    version: '0.2.26',
    date: '2026-11-08',
    en: [
      'The phone app has a new look: cards, the plan usage as rings and a board next to the list.',
      'An agent that needs you shows its real choices, so one tap on the phone answers it.',
      'The phone app has the Dark, Gray and Light themes of Octo, with haptics and reduce motion.',
      'On the phone a folder can be searched, and the changes of a branch read file by file.',
    ],
    'pt-BR': [
      'O app do celular ganhou visual novo: cartões, o uso do plano em anéis e um quadro ao lado da lista.',
      'Um agente que precisa de você mostra as opções reais, então um toque no celular responde.',
      'O app do celular tem os temas Escuro, Cinza e Claro do Octo, com vibração e menos animação.',
      'No celular dá para buscar uma pasta e ler as mudanças de um branch arquivo por arquivo.',
    ],
  },
  {
    version: '0.2.25',
    date: '2026-11-08',
    en: [
      'The sidebar lists every agent of a session, each with its running subagents under it.',
      'Subagents keep showing after a /clear or a /resume, and for a Claude started from a terminal.',
      'The plan usage keeps its numbers when Claude is slow to answer, instead of showing it as unavailable.',
      'The usage rings of a collapsed sidebar fill as the plan is used.',
      'On the Mac the icon has the same size as every other icon in the Dock.',
      'An Octo installed from the Microsoft Store leaves its updates to the Store.',
    ],
    'pt-BR': [
      'A barra lateral lista todos os agentes de uma sessão, cada um com seus subagentes rodando logo abaixo.',
      'Os subagentes continuam aparecendo depois de um /clear ou /resume, e também num Claude aberto pelo terminal.',
      'O uso do plano mantém os números quando o Claude demora a responder, em vez de aparecer como indisponível.',
      'Os anéis de uso da barra lateral recolhida enchem conforme o plano é usado.',
      'No Mac o ícone tem o mesmo tamanho de todos os outros ícones do Dock.',
      'O Octo instalado pela Microsoft Store deixa as atualizações com a Store.',
    ],
  },
  {
    version: '0.2.24',
    date: '2026-11-07',
    en: [
      'Octo checks the version of every code agent when it opens, tells you when a new one is out and updates it for you with one click.',
      'A collapsed sidebar still shows the plan usage, as one ring per window around the icon of each provider.',
      'The sidebar and the agent panel slide when they collapse and expand.',
      'Rename an agent with a double click on its title or on its tab.',
      "What's new now has its own button in the sidebar, and every release note is in Settings, under Updates.",
      'With the sidebar collapsed, the volume opens beside the bell instead of covering the other icons.',
      'Kai peeking from the corner is the new icon of the app.',
    ],
    'pt-BR': [
      'O Octo confere a versão de cada code agent ao abrir, avisa quando sai uma nova e atualiza para você com um clique.',
      'A barra lateral recolhida continua mostrando o uso do plano, com um anel por janela em volta do ícone de cada provedor.',
      'A barra lateral e o painel do agente deslizam ao recolher e expandir.',
      'Renomeie um agente com um clique duplo no título ou na aba dele.',
      'As novidades ganharam um botão na barra lateral, e todas as notas de versão ficam em Configurações, em Atualizações.',
      'Com a barra lateral recolhida, o volume abre ao lado do sino em vez de cobrir os outros ícones.',
      'O Kai espiando do canto é o novo ícone do app.',
    ],
  },
  {
    version: '0.2.23',
    date: '2026-11-07',
    en: [
      'Real notifications on Windows and a bouncing icon in the macOS Dock when an agent waits for you or finishes.',
      'Drag, pin and choose the tabs, with the overview among them.',
      'The sidebar and the agent panel collapse.',
      'The stop button of a card takes the click on the whole of it.',
    ],
    'pt-BR': [
      'Notificações de verdade no Windows e o ícone pulando no Dock do macOS quando um agente espera por você ou termina.',
      'Arraste, fixe e escolha as abas, com a visão geral entre elas.',
      'A barra lateral e o painel do agente recolhem.',
      'O botão de parar de um card aceita o clique nele inteiro.',
    ],
  },
  {
    version: '0.2.22',
    date: '2026-11-07',
    en: [
      'Install a missing agent from Settings.',
      'Turn the alert sound on and off from a bell in the sidebar and set how loud it plays.',
      'The sidebar shows the provider and the model of each agent.',
      'Rename a session with a double click on its title.',
      'Resize the panel of an agent.',
      'A gray theme next to the dark and the light ones.',
    ],
    'pt-BR': [
      'Instale um agente que falta pelas Configurações.',
      'Ligue e desligue o som dos alertas por um sino na barra lateral e escolha o volume.',
      'A barra lateral mostra o provedor e o modelo de cada agente.',
      'Renomeie uma sessão com um clique duplo no título.',
      'Redimensione o painel de um agente.',
      'Um tema cinza ao lado do escuro e do claro.',
    ],
  },
  {
    version: '0.2.21',
    date: '2026-11-06',
    en: ['Drag an agent from its line in the sidebar to another session.', 'Windows picks up the new icon of the app right away.'],
    'pt-BR': ['Arraste um agente pela linha dele na barra lateral para outra sessão.', 'O Windows passa a mostrar o novo ícone do app na hora.'],
  },
];

export function noteItems(note, code = language()) {
  return note[code] || note.en;
}

export function notesUnseen(seen) {
  return seen !== NOTES[0].version;
}

export function noteBlock(note, current) {
  return h(
    'section',
    { class: `note${current ? ' current' : ''}` },
    h('div', { class: 'note-head' }, h('span', { class: 'note-version' }, `Octo ${note.version}`), current ? h('span', { class: 'note-tag' }, t('this version')) : null, h('span', { class: 'note-date' }, note.date)),
    h('ul', { class: 'notes-list' }, noteItems(note).map((item) => h('li', null, item))),
  );
}

function paintButton() {
  const button = $('whats-new');
  button.classList.toggle('unseen', notesUnseen(storage.get(SEEN_KEY)));
}

function showNotes(seeAll) {
  const [latest] = NOTES;
  storage.set(SEEN_KEY, latest.version);
  paintButton();
  const all = () => {
    closeDialog();
    seeAll();
  };
  openDialog(t("What's new in Octo {version}", { version: latest.version }), h('ul', { class: 'notes-list' }, noteItems(latest).map((item) => h('li', null, item))), [
    h('button', { class: 'button', type: 'button', onclick: all }, t('All release notes')),
    h('button', { class: 'button primary', type: 'button', onclick: closeDialog }, t('Close')),
  ]);
}

export function initNotes(seeAll) {
  const button = $('whats-new');
  button.replaceChildren(svg(ICON_GIFT));
  button.addEventListener('click', () => showNotes(seeAll));
  paintButton();
}
