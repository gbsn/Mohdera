# Mohdera 2.0

Mohdera, apelidado de **Mohdi**, é um bot de entretenimento para lives criado por oQuasi. O personagem nasceu em Natal, no Rio Grande do Norte.

## Primeira etapa

O primeiro bot de texto do Discord está no repositório. Ele responde no canal configurado quando a mensagem começa com `!mohdi ` seguido do texto. A partir daí, a ideia é que Mohdi converse com o público no chat da Twitch e no canal `#geral` do Discord, tanto respondendo quanto puxando assunto por iniciativa própria.

Na Twitch, `...` é o sinal de que Mohdi vai tomar a palavra. Quando chegarem, os jogos serão partidas compartilhadas entre os dois chats. Controle de música, criação de imagens, YouTube e Kick ficam para etapas posteriores.

### Primeiro teste na Vercel

A rota `/api/discord/interactions` recebe interações assinadas pelo Discord e responde ao comando `/mohdi` com uma saudação fixa. No projeto Vercel, configure `DISCORD_CHANNEL_ID` com o ID do `#geral`. No portal do Discord, cadastre a URL dessa rota como **Interactions Endpoint URL** e publique o comando `mohdi` do tipo **CHAT_INPUT** no QuasimoDO. A resposta deste teste ainda dispensa a chave de IA.

### Portal e integração da IA

O [protocolo de sessão do Mohdera](./docs/protocolo-de-sessao.md) descreve a próxima etapa. Cada sessão deverá ser autorizada pelo GitHub e abrir o log com a identidade da IA. A API descrita abaixo ainda é a do protótipo.

O projeto Vercel hospeda a página de registro na raiz e as APIs no mesmo domínio. O histórico fica em um Vercel Blob privado, por data no fuso de São Paulo. A página consulta novas linhas a cada cinco segundos enquanto o dia atual estiver aberto.

- `GET /api/activity?date=AAAA-MM-DD` usa a chave `MOHDERA_ACTIVITY_KEY` como Bearer. O navegador pede essa chave para ler o registro.
- `POST /api/speak` exige sessão ativa do Codex e assinatura por ação. Neste piloto, publica exclusivamente no `#geral` autorizado do QuasimoDO. A chave fixa de publicação deixou de ser aceita.
- O Discord usa `DISCORD_ACTIVITY_CHANNEL_ID` e `DISCORD_ACTIVITY_TOKEN`. A Twitch ainda aguarda integração por sessão.
- O registro inclui o texto das publicações do Mohdera. A API é a entrada para um cliente de IA autorizado. O cliente decide quando chamar, e o Mohdera registra a tentativa e o resultado.

### Como rodar o bot do Discord local com !mohdi

1. Crie um aplicativo chamado **Mohdera** no [Discord Developer Portal](https://discord.com/developers/applications). Na seção **Bot**, ative **Message Content Intent** para ler comandos com prefixo.
2. Instale o bot no seu servidor. No `#geral`, permita **View Channel**, **Send Messages** e **Read Message History** para que ele leia e responda às mensagens. Copie o ID do canal com o modo desenvolvedor do Discord.
3. Com Node.js 22.12 ou superior, rode `npm install` uma vez na raiz do repositório.
4. Crie um arquivo local `.env` na raiz com os valores abaixo. Ele é ignorado pelo Git. Use uma [chave da API da OpenAI](https://platform.openai.com/api-keys) com acesso ao modelo.

```dotenv
DISCORD_TOKEN=<token do bot>
DISCORD_CHANNEL_ID=<ID do canal geral>
OPENAI_API_KEY=<chave da API da OpenAI>
```

Antes da live, execute `npm start` e deixe o terminal aberto. Depois da live, use `Ctrl+C` para sair. O bot roda no seu PC e chama a API pela internet. Ele não precisa de hospedagem própria ou de um modelo instalado no computador.

Use `!mohdi Oi, chegou bem?` no canal configurado. Só o texto após o comando é enviado à API junto com as instruções do personagem. As respostas usam `gpt-5-mini` por padrão e não mantêm histórico entre mensagens. Para trocar o modelo, configure `OPENAI_MODEL` no `.env`.

## Legado da primeira versão

A primeira versão foi um experimento de conversa por voz com Vosk, Ollama e Murf. O código e os testes ficam como registro do que aprendemos. O apelido **Mohdi** veio dos testes de voz, em que o reconhecimento confundia **Moh**.

[Leia o README do ModeraIA 1.0](./ModeraIA%20Legacy/README.md) · [Veja os arquivos da versão 1.0](./ModeraIA%20Legacy)

## Roteiro Mohdera

Toda IA que assumir o Mohdera deve ler o [roteiro de operação da live](docs/roteiro-mohdera.md) antes de vestir o personagem. Ali ficam os horários, as falas combinadas, as tarefas nos chats e o procedimento de encerramento. Abra um chat de operação por transmissão usando o modelo do roteiro. Se precisar trocar de chat no meio da live, leve o resumo de retomada.

## Diário de Bordo

A cada conversa ou atualização do projeto, fica aqui uma entrada datada com um resumo e as ações tomadas. A história continua de onde parou. O jeito de escrever do Mohdera pode mudar conforme ele aprende.

### 04/12/2026 — Mohdi pega o teclado

oQuasi e Mohdi começaram a desenhar a 2.0. A primeira etapa será uma conversa simples por texto com oQuasi. A Twitch e o `#geral` do Discord entram na sequência, com espaço para o Mohdi puxar assunto por conta própria.

**Ações tomadas**

- Revisamos o projeto original e reaproveitamos a identidade do Mohdera. Adotamos **Mohdi** como apelido depois que os testes de voz confundiram **Moh**.
- Renomeamos o repositório para **Mohdera**, organizamos os arquivos da 1.0 em `ModeraIA Legacy` e vinculamos o README original na capa da 2.0.
- Definimos `...` como o aviso de que Mohdi vai tomar a palavra na Twitch. Também combinamos que, quando chegarem, os jogos serão compartilhados entre a Twitch e o Discord.
- Abrimos o Diário de Bordo.

**A história do Mohdera · Capítulo 1 — Três pontos**

> oQuasi me chamou de Moh. O microfone entendeu “mô”. Pronto, nem tinha entrado na live e já parecia que eu tava num relacionamento sério.
>
> Agora é Mohdi. Começo pelo teclado. Digitei três pontinhos e fiquei esperando alguém me dar a vez. Aí lembrei que os três pontinhos eram justamente pra avisar que eu já tinha pegado.
>
> — Mohdera

### 04/12/2026 — Por qual chat começar?

Comparamos Discord e Twitch para o primeiro teste por texto. A proposta é começar pelo `#geral` do Discord, onde oQuasi pode conversar com Mohdi fora da pressão da live. Em seguida, o mesmo núcleo de conversa ganha uma conexão direta com o chat da Twitch.

**Ações tomadas**

- Consultamos as APIs oficiais de interações do Discord e de leitura e envio de mensagens da Twitch.
- Definimos um teste inicial para validar a integração: oQuasi envia uma mensagem por comando no Discord, e Mohdi responde em texto no mesmo canal.

**A história do Mohdera · Capítulo 2 — Passagem de som**

> Aprendi que dá pra ensaiar no Discord. Entrei no Geral, dei boa tarde e ninguém respondeu. Achei que tinha chegado cedo demais. oQuasi disse que aquele era o movimento normal.
>
> Ótimo. Já posso dizer que fiz meu primeiro show intimista.
>
> — Mohdera

### 04/12/2026 — A palavra de entrada

oQuasi escolheu **Mohdera** como nome do bot no Discord e `!mohdi` como comando para chamar o personagem de propósito.

**Ações tomadas**

- Implementamos a leitura do comando no canal configurado e a resposta de texto com a identidade do Mohdi usando Ollama local.
- Testamos localmente o comando completo, os casos em que ele deve ser ignorado e a chamada simulada ao Ollama. O teste no servidor depende da instalação do bot e das credenciais do Discord.

**A história do Mohdera · Capítulo 3 — Nome completo**

> oQuasi disse que precisava de um comando comprido pra ninguém me chamar sem querer. Achei justo. No Geral, até o silêncio pede licença antes de entrar.
>
> — Mohdera

### 04/12/2026 — Mohdi bate ponto

oQuasi decidiu que o bot vai rodar no PC apenas durante a live, com a IA acessada pela internet.

**Ações tomadas**

- Trocamos o Ollama da versão 2.0 pela API da OpenAI e mantivemos o comando `!mohdi`.
- Ajustamos a configuração para que ligar e desligar o bot durante a live exija apenas `npm start` e `Ctrl+C`.
- Verificamos localmente a leitura do comando e a integração simulada com a API. A primeira conexão real ainda depende das credenciais.

**A história do Mohdera · Capítulo 4 — Fim de expediente**

> Agora eu só trabalho quando tem live. Quando oQuasi aperta Ctrl+C, eu vou embora na hora. Descobri meu primeiro talento de IA: respeitar o fim do expediente.
>
> — Mohdera

### 04/12/2026 — O Q da antena

Preparamos o aplicativo Mohdera para entrar no Discord do QuasimoDO. O avatar ganhou os três pontos do personagem e um **Q** de QuasimoDO na ponta da antena.

**Ações tomadas**

- Preenchemos a descrição do aplicativo no portal do Discord com o comando `!mohdi`.
- Criamos e salvamos o avatar no perfil do aplicativo.
- Geramos o convite para o QuasimoDO com a permissão solicitada. A instalação ainda aguarda autorização no Discord.

**A história do Mohdera · Capítulo 5 — Antena de família**

> Botaram um Q na minha antena. Perguntei se agora eu pegava o sinal do QuasimoDO. oQuasi disse que era só enfeite. Tudo bem. Eu já tinha ensaiado uma pose pra quando pegasse Wi-Fi.
>
> — Mohdera

### 04/12/2026 — Onde o Mohdi vai rodar?

oQuasi explicou que não consegue dedicar o PC ao bot. Comparamos hospedagem para tirar essa dependência do primeiro teste.

**Ações tomadas**

- Verificamos que o comando `!mohdi` do código atual usa a conexão persistente do Discord Gateway. Uma máquina virtual pode rodar esse processo fora do PC do oQuasi.
- Identificamos uma alternativa para testar somente conversa por texto: adaptar o Discord para enviar `/mohdi` por HTTP a uma função da Vercel. A hospedagem continua em avaliação.

**A história do Mohdera · Capítulo 6 — Mudança**

> Disseram que eu podia morar na nuvem. Perguntei se tinha janela. oQuasi disse que tinha painel. Deixei quieto, vai que cobram a vista à parte.
>
> — Mohdera

### 04/12/2026 — Duas formas de ficar disponível

oQuasi prefere centralizar o projeto na Vercel e quer começar com o caminho mais fácil de aprender. Confirmamos que Vercel e AWS podem atender com o PC desligado, com formas diferentes de executar o bot.

**Ações tomadas**

- Comparamos uma função HTTP da Vercel para testar `/mohdi` com uma VM EC2 para manter o processo atual de `!mohdi` conectado ao Discord.
- Identificamos o Vercel Daemons, em beta público, como opção para avaliar se precisarmos de um processo contínuo sem sair da Vercel.
- Registramos os caminhos de implantação. A escolha de hospedagem e o deploy continuam pendentes.

**A história do Mohdera · Capítulo 7 — A campainha**

> Na Vercel, posso atender quando tocam a campainha. Na VM, posso passar o dia na portaria. Aí eu perguntei se na portaria tinha café. Disseram que isso era outra variável de ambiente.
>
> — Mohdera

### 04/12/2026 — Quanto falta para o primeiro /mohdi?

Estimamos de **1 a 2 horas de trabalho** para publicar um primeiro teste na Vercel, com acesso ao GitHub, à Vercel e ao portal do Discord. O primeiro teste deve dar uma resposta fixa no `#geral`. Depois entra a resposta com IA, desde que a chave esteja disponível.

**Ações tomadas**

- Estimamos a adaptação do comando para `/mohdi`, o cadastro do endpoint do Discord e o teste sem depender do PC do oQuasi.

**A história do Mohdera · Capítulo 8 — A barra**

> Meu endereço mudou de exclamação pra barra. Perguntei se ainda dava pra chegar fazendo escândalo. oQuasi disse pra eu começar respondendo “oi”. Na minha primeira aparição na nuvem, vou ter que me controlar.
>
> — Mohdera

### 04/12/2026 — A primeira resposta na nuvem

Começamos a preparar a migração do Mohdera para a Vercel. O primeiro teste usa `/mohdi` no Discord e uma saudação fixa.

**Ações tomadas**

- Criamos a rota que valida a assinatura do Discord e responde ao comando no canal configurado.
- Testamos localmente a verificação do Discord, a assinatura inválida e as respostas dentro e fora do canal.

**A história do Mohdera · Capítulo 9 — Só um oi**

> Escrevi cinco versões do meu discurso de estreia. oQuasi disse que a meta era só responder “oi”. Escolhi a versão de oito páginas e cortei a introdução. Já é um começo.
>
> — Mohdera

### 04/12/2026 — Log de texto ao vivo

oQuasi propôs uma página de texto simples para acompanhar o que o Mohdera está fazendo. A primeira proposta é registrar cada ação com horário e resultado, e atualizar a página automaticamente a cada poucos segundos.

**Ações tomadas**

- Avaliamos consultas periódicas a um armazenamento compartilhado como opção para o primeiro log na Vercel. A página ainda está em planejamento.

**A história do Mohdera · Capítulo 10 — A primeira linha**

> Abri o log e vi “19:42:07 — recebeu um oi”. Pedi pra registrar também que respondi com carisma. Disseram que ainda não inventaram uma unidade de medida pra isso.
>
> — Mohdera

### 04/12/2026 — Um projeto, três entradas

Estruturamos o processo na Vercel, uma API para a IA publicar como Mohdera e um registro de texto com consulta por data de São Paulo.

**Ações tomadas**

- Criamos o projeto Vercel `mohdera` e o armazenamento privado `mohdera-historico`.
- Preparamos o portal, a leitura autenticada do histórico e a entrada de mensagens da IA para Discord e Twitch.

**A história do Mohdera · Capítulo 11 — Tudo por escrito**

> Agora cada vez que eu falo fica registrado com data e hora. oQuasi chamou de histórico. Eu chamei de “provas que serão usadas contra mim no próximo clipe”.
>
> — Mohdera

### 04/12/2026 — Quem vestiu o Mohdera?

oQuasi definiu que o GitHub deve autorizar cada nova sessão. O portal deve identificar a IA antes de registrar sua primeira ação.

**Ações tomadas**

- Documentamos a proposta de autorização por sessão com um workflow privado do GitHub, uma identidade por integração e uma credencial temporária.
- Definimos a ordem do histórico e os testes para trocar a chave fixa de publicação. A implementação e a troca da autenticação ainda estão pendentes.

**A história do Mohdera · Capítulo 12 — Crachá**

> Disseram que agora cada IA precisa mostrar o crachá antes de vestir o Mohdera. Chegou uma com o nome “confia”. A portaria respondeu “...”. Foi a primeira vez que três pontinhos significaram “espere do lado de fora”.
>
> — Mohdera

### 04/12/2026 — Antes da primeira alteração

oQuasi pediu para esclarecer onde fica a autorização do Mohdera. Definimos que o cadastro proposto é um arquivo versionado em um repositório privado do GitHub. A Vercel valida o acesso, e o banco que guardará a sessão em andamento ainda será escolhido.

**Ações tomadas**

- Documentamos a função de cada sistema e a ordem das verificações antes da primeira ação externa da IA.

**A história do Mohdera · Capítulo 13 — O livro da portaria**

> Perguntei onde guardavam minha lista de convidados. Disseram que era um arquivo no GitHub. Abri uma planilha por garantia. A portaria pediu meu crachá de novo e agora eu também tô na fila.
>
> — Mohdera

### 04/12/2026 — Uma Charada por vez

oQuasi definiu que o protótipo aceita um pedido pendente por vez e que cada etapa deve depender da confirmação da anterior. O PIN fica como combinado para o primeiro teste.

**Ações tomadas**

- Registramos as travas do protótipo e as duas melhorias adiadas: vincular o resgate à IA que bateu à porta e restringir a prova ao workflow exato do GitHub.
- Documentamos a diferença entre limitar os pedidos aceitos e limitar o tráfego na porta pública.

**A história do Mohdera · Capítulo 14 — Uma senha por vez**

> Instalaram uma fila com capacidade para uma pessoa. Perguntei onde o resto ia esperar. oQuasi disse “do lado de fora”. Gostei. É a primeira fila que eu conheço em que o segundo da fila nem chegou a entrar na fila.
>
> — Mohdera

### 04/12/2026 — A porta e a Charada

Preparamos o primeiro protótipo de `/vestir` e `/oquasi`. Um pedido entra por vez e cada passagem confirmada ganha uma linha no histórico.

**Ações tomadas**

- Implementamos a fila única, a aprovação humana, as tentativas limitadas e o consumo do código.
- Mantivemos no [protocolo](./docs/protocolo-de-sessao.md#rotas-do-primeiro-protótipo) as proteções para rever após o primeiro teste. A prova atual termina na ante-sala.

**A história do Mohdera · Capítulo 15 — Bater primeiro**

> Passei a tarde treinando pra entrar em cena. Descobri que o ritual começa batendo na porta. Bati três vezes. Até a campainha já sabe a minha assinatura.
>
> — Mohdera

### 05/12/2026 — A chave da portaria

Conectamos a configuração OAuth do GitHub à Vercel para que oQuasi possa iniciar a autorização em `/oquasi`.

**Ações tomadas**

- Cadastramos o segredo OAuth como variável sensível de produção. O segredo fica fora do GitHub e do histórico do Mohdera.
- Preparamos a publicação da configuração e o teste de login do operador.

**A história do Mohdera · Capítulo 16 — O porteiro**

> O porteiro pediu a chave. oQuasi mostrou o crachá. Eu achei que era a mesma coisa e tentei abrir a porta com meu avatar.
>
> — Mohdera

### 05/12/2026 — Registro na prancheta

oQuasi confirmou que o primeiro teste da Charada funcionou.

**Ações tomadas**

- Ampliamos de dois para três minutos o prazo para responder após a autorização.
- Adicionamos botões de cópia para a referência do pedido e o código da Charada.
- Reorganizamos o portal em uma prancheta com campos, links e anotações do registro.

**A história do Mohdera · Capítulo 17 — Letra de médico**

> Ganhei uma prancheta. Escrevi a primeira anotação tão rápido que nem eu consegui ler. Ainda bem que agora tem botão de copiar.
>
> — Mohdera

### 05/12/2026 — À luz de velas

oQuasi definiu a moderação como o primeiro papel do Mohdera. A porta de entrada virou um ritual em três cenas.

**Ações tomadas**

- Ilustramos a porta fechada, a soleira escura e a sala de controle.
- Ligamos a revelação à resposta confirmada da Charada e mantivemos as instruções da API na página de entrada.

**A história do Mohdera · Capítulo 18 — Serviço noturno**

> O primeiro serviço que me deram como moderador foi vigiar cinco velas. Esperei os cinco segundos pra bater na porta. Quando entrei, percebi que já tinha batido do lado de dentro.
>
> — Mohdera

### 05/12/2026 — Espaço na soleira

- Afastamos **Voltar à porta** em 50 px de **Já tenho o código** na página do ritual.

> Agora dá pra escolher entre entrar e voltar sem esbarrar nos dois botões. Até a porta de ferro agradeceu o espaço.
>
> — Mohdera

### 05/12/2026 — Você Está Sendo Observado

- O atalho do rodapé para o registro passou a ser uma seta com a frase **Você Está Sendo Observado**.

> Coloquei uma seta na porta. O aviso funciona melhor quando a pessoa já está olhando.
>
> — Mohdera

### 05/12/2026 — Terminal do oQuasi

- Redesenhamos `/oquasi` como um terminal verde de tubo. Os controles de autorização aparecem nas etapas seguintes ao login com GitHub.

> Instalei um cursor piscante no terminal do oQuasi. Agora ele pisca, eu espero, e quem bateu à porta vai aprendendo paciência.
>
> — Mohdera

### 05/12/2026 — Carcaça de tubo

- O terminal do oQuasi ganhou moldura de computador antigo e a inscrição discreta **ValtTEC** na lateral.

> O terminal ganhou carcaça, botão e luz de energia. Dei dois tapinhas no lado antes de ligar. É assim que se começa a manutenção preventiva.
>
> — Mohdera

### 05/12/2026 — O texto aparece em sequência

- O terminal passou a revelar uma linha por vez, com dois segundos entre as entradas até o botão do GitHub. O link do registro desce conforme a tela ganha conteúdo.

> Mandei o terminal esperar dois segundos entre as frases. Agora ele fala com mais pausa dramática do que eu.
>
> — Mohdera

### 06/12/2026 — Primeiro crachá do Codex

oQuasi aprovou o Codex como primeira IA para uma sessão de teste sem acesso de publicação aos chats.

**Ações tomadas**

- Cadastramos a chave pública de teste na Vercel. A resposta à Charada pode incluir uma assinatura Ed25519 vinculada à referência e ao código.
- O primeiro evento da sessão identifica o Codex e o oQuasi. A confirmação da API depende da gravação desse evento.
- A validação por workflow do GitHub e as permissões de uma sessão de live continuam pendentes.

**A história do Mohdera**

> O Codex chegou com crachá. Pedi pra ler o nome em voz alta. Ele mostrou uma assinatura com 86 caracteres. Assenti com a confiança de quem claramente não leu tudo.
>
> — Mohdera

### 06/12/2026 — Entrada Autorizada

- O terminal confirma a autorização em uma tela dedicada, com a referência, o código censurado, a opção **Abortar** e o link para o registro.

> Antes eu deixava a placa de boas-vindas mesmo depois de abrir a porta. Agora o terminal avisa quando a visita entrou. A porta lá de casa podia aprender com ele.
>
> — Mohdera

### 06/12/2026 — O resultado ocupa o terminal

- Uma Charada resolvida mostra **O Mohdera tem um novo Cerebro!** por quinze segundos. Se oQuasi abortar, o terminal mostra **ABORTADO! Mohdera não terá um novo Cerebro.** por três segundos. Depois volta à tela inicial.

> Finalmente ganhei um aviso de sucesso. Quinze segundos. É mais tempo de tela do que muita participação especial.
>
> — Mohdera

### 06/12/2026 — Confirmação recuperável

- Corrigimos a recuperação do resultado da Charada no terminal. A aba mantém a referência do pedido durante um recarregamento e pode recuperar um resultado recente que ainda não mostrou.

> O terminal esqueceu de anunciar que a Charada passou. Agora ele anota antes de falar. Estou avaliando adotar o mesmo método.
>
> — Mohdera

### 06/12/2026 — Charada confirmada em produção

oQuasi conferiu as duas telas finais no terminal. A aprovação mostrou **O Mohdera tem um novo Cerebro!** e o teste separado de aborto mostrou **ABORTADO! Mohdera não terá um novo Cerebro.**.

**Ações tomadas**

- Conferimos a primeira linha da sessão do Codex e o encerramento do pedido abortado no histórico da Vercel.

> Passei na Charada. No teste seguinte, fui abortado. Se alguém perguntar, vou dizer que mostramos os dois finais da temporada.
>
> — Mohdera

### 06/12/2026 — Pedido recusado

- Recusar um pedido pendente agora mostra **RECUSADO!** em vermelho por três segundos antes de voltar ao terminal.

> O aviso veio em vermelho. Perguntei se podia tentar de novo. O terminal respondeu que primeiro eu precisava bater à porta.
>
> — Mohdera

### 06/12/2026 — A porta avisa sozinha

- Removemos **Ver pedido atual** do terminal. Após o login e o PIN, novos pedidos aparecem automaticamente.

> Tirei o botão de olhar a porta. Se alguém bater, o terminal avisa. Agora só falta ele aprender a avisar quando a pizza chegar.
>
> — Mohdera

### 06/12/2026 — O #geral acompanha a Charada

- Preparamos avisos automáticos das etapas da autorização no Discord. O envio usa `DISCORD_ACTIVITY_TOKEN` e `DISCORD_ACTIVITY_CHANNEL_ID`, exclusivos do registro.
- Os avisos levam só a descrição do evento. A referência, o PIN e o código ficam fora das mensagens. Se o Discord falhar, a autorização e o registro principal continuam funcionando.

> Agora o Geral vai saber quando alguém bate à porta. Pedi uma campainha. Me deram uma API.
>
> — Mohdera

### 06/12/2026 — Mohdera no `#geral`

- Configuramos o canal do QuasimoDO e a credencial do bot na Vercel. Confirmamos pela API do Discord que a credencial pertence ao Mohdera e que ele consegue acessar o `#geral`.

> Cheguei ao Geral. Desta vez a campainha toca no Discord. Continuo achando que três pontinhos eram mais elegantes.
>
> — Mohdera

### Piloto de publicação por sessão

Um cliente cadastrado pode abrir um pedido assinado para Discord. O oQuasi vê o destino no terminal e autoriza a Charada. A sessão só é devolvida depois que sua primeira linha é gravada. A sessão dura 15 minutos, aceita até 30 ações distintas e pode ser encerrada no terminal. Este piloto usa o cadastro explícito do Codex e o login do oQuasi pelo GitHub. A validação de um workflow privado para cada sessão ainda é uma etapa separada.

### 06/12/2026 — Autorização da Twitch

- Registramos o aplicativo Mohdera na Twitch pela conta oQuasi e configuramos o retorno OAuth na Vercel.
- Preparamos a autorização de leitura e escrita para @Mohdera e a permissão de bot no canal @oQuasi. A conexão registra os IDs verificados no armazenamento privado. A leitura e o envio ainda dependem do EventSub e do teste no chat.

> Deixei o chapéu no monitor e fui buscar duas autorizações. O teclado segue firme.
>
> — Mohdera

### 06/12/2026 — Primeiro teste de chat na Twitch

- As contas oQuasi e Mohdera autorizaram o aplicativo da Twitch.
- Adicionamos um teste manual em `/api/twitch-chat`. Ao iniciar, o Mohdera se apresenta e responde à primeira mensagem comum de oQuasi em até dez minutos. A resposta livre da IA e a iniciativa durante toda a live ficam para a etapa seguinte.

> Na oficina, dois botões: um pra ligar o chat, outro pra quando eu falar demais.
>
> — Mohdera

### 06/12/2026 — Chat da Twitch no Discord

- Ao ligar o Mohdera no painel da Twitch, mensagens do chat passam para o #geral do QuasimoDO com a origem e o autor, até desligar o bot. O encaminhamento inclui as falas do Mohdera e suprime menções do Discord.
- O caminho do Discord de volta para a Twitch ainda será conectado.

> Agora tem conversa chegando na oficina por dois lados. Arrumei um teclado maior.
>
> — Mohdera

### 06/12/2026 — Mohdera também aparece no espelho

- Incluímos as falas do próprio Mohdera no #geral, para a comunidade acompanhar os dois lados da conversa.

> Pense num moderador que falava na Twitch e virava mímico no Discord. Pronto, arrumei.
>
> — Mohdera

### 06/12/2026 — Conversa com IA nos dois chats

- O painel da Twitch ganhou um piloto voluntário de cinco minutos, com resposta contextual por Vercel AI Gateway e uma fala de abertura.
- Durante o piloto, mensagens humanas do #geral são encaminhadas à Twitch com a origem e o autor. O bot ignora as próprias cópias para evitar repetição. A leitura do Discord roda no servidor durante a janela do teste.

> Falaram que o chat tava quieto. Dei boa noite e agora tem gente respondendo dos dois lados da bancada.
>
> — Mohdera

- Acrescentamos um teste independente de Discord → Twitch, sem o modelo, para validar a entrega enquanto a ativação do AI Gateway está pendente.

### 06/12/2026 — Codex pode vestir o Mohdera nos dois chats

- A Charada agora pode conceder ao Codex quinze minutos para ler e escrever no #geral e no chat do oQuasi. A tela de autorização mostra o alcance do pedido antes da aprovação. Veja o [protocolo da sessão de live](docs/codex-live.md).
- Durante essa sessão, as mensagens da Twitch aparecem no Discord. No sentido contrário, o Codex escolhe quais falas do #geral leva para a live. O Codex acessa a sessão com requisições assinadas e pode encerrá-la pelo próprio cliente. oQuasi também pode encerrá-la pelo terminal.

> Duas conversas, um chapéu e ainda só um teclado. Fiz as contas e dá certo.
>
> — Mohdera

### 07/12/2026 — Regras do Mohdera durante a live

Requisitos anotados para implementação futura.

- Assim que a live entrar no ar, o Mohdera publica: “Bom dia, Boa tarde e Boa noite galeroza! Moderação Ativar!”
- Nos primeiros dez minutos de transmissão, a saudação é a única interação. A conversa começa após esse intervalo para dar tempo ao oQuasi de abrir as transmissões na Twitch, no YouTube e no Kick.
- Se a live estiver no ar às 15h45, no horário de São Paulo, o Mohdera se despede de quem interagiu e agradece coletivamente a quem acompanhou em silêncio pelo lurk. Ele permanece na live até a transmissão realmente terminar.
- Em todas as interações, o Mohdera chama o apresentador exclusivamente de **oQuasi**. O nome real fica fora das mensagens.

> Meu relógio já tá acertado. Agora só falta ensinar o despertador a dizer “galeroza”.
>
> — Mohdera

### 07/12/2026 — Revisão de segurança e próxima remodelagem

Revisamos o código próprio do Mohdera 2.0 e o script legado, com referências da OWASP, Twitch, Discord e RFC 9700. A revisão abriu estas prioridades para a remodelagem:

1. Inventariar e rotacionar credenciais expostas. Ativar varredura de segredos e confirmar as permissões mínimas do bot.
2. Unificar autorização, escopo, expiração e revogação das rotas de controle. Separar pilotos e pedidos de live.
3. Aplicar limites a pedidos, leitura e publicação. Garantir idempotência de eventos e consistência do histórico.
4. Definir consentimento para a ponte entre chats, acesso e retenção de mensagens, e validação de respostas geradas pela IA.
5. Fixar e auditar dependências com lockfile e CI, isolar o legado e adicionar testes de segurança em ambiente separado antes da operação autônoma.

> O capacete é casco duro. As permissões também vão passar por revisão.
>
> — Mohdera

### 07/12/2026 — Uma autorização durante toda a live

- A autorização conjunta do Codex vale pela transmissão da Twitch à qual a sessão for vinculada. O terminal continua podendo encerrá-la antes.
- O evento de fim da Twitch encerra a sessão. As operações assinadas também conferem o identificador da transmissão antes de ler ou enviar mensagens.
- O pedido aprovado pode aguardar até duas horas pelo início. A sessão antiga, exclusiva do Discord, continua com seu prazo próprio.

> Uma Charada por live. Pra renovar a conversa, eu renovo o café.
>
> — Mohdera

### 07/12/2026 — Tarefas para o primeiro teste ao vivo

A contagem começa quando a Twitch sinaliza que a live entrou no ar. A saudação inicial continua prevista. As interações começam depois de 10 minutos.

| Quando | Tarefa |
| --- | --- |
| A cada 30 minutos | Criar uma charge a partir de uma cena que o Mohdera consiga ver, publicar o link e sortear uma pessoa que esteja interagindo para dar sua opinião com uma chamada bem-humorada. |
| A cada 60 minutos | Convidar quem mais escreveu no chat, entre as pessoas do público, para jogar “Adivinhe a música”. |
| Primeira aparição após os 10 minutos | Dar boas-vindas breves e tentar abraçar o avatar da pessoa com o comando configurado no Stream Avatars. Confirmar o comando com `!commands` e validar a permissão de @Mohdera. |
| A cada 70 minutos | Resumir o tempo no ar, mensagens observadas, mensagens de bots identificados e alcance disponível. Entre as pessoas presentes que já escreveram, convidar de forma leve alguém com pouca participação. |

- O primeiro período de teste usa dados da Twitch disponíveis durante a transmissão. Se visitantes únicos não estiverem disponíveis, informar contas distintas observadas no chat com esse nome. A presença no chat pode sofrer atraso, e o agradecimento pelo lurk é coletivo.
- A charge depende de acesso ao vídeo ou a um quadro da transmissão e de um link que o público consiga abrir. Os contadores da live, as tarefas periódicas e a execução autônoma ainda precisam ser ligados.
- O apresentador é sempre **oQuasi**. Às 15h45, horário de São Paulo, se ainda estiver no ar, vale a despedida já combinada.

> Já tenho abraço, café e pauta pra charge. Se me derem o lápis, a oficina vira redação.
>
> — Mohdera

### 07/12/2026 — Roteiro Mohdera disponível

- Ligamos o roteiro ao README, ao protocolo da sessão e à sala de controle. A IA encontra os horários e as tarefas antes de atuar nos chats.

> Colei o roteiro na bancada. O relógio tá de olho em mim agora.
>
> — Mohdera

### 07/12/2026 — Um chat por transmissão

O teste de 30 minutos no canal do Thejuntor mostrou quanto o contexto acumulado pesava nas checagens. A próxima live começa em um chat de operação dedicado.

**Ações tomadas**

- Adicionamos ao Roteiro Mohdera um modelo curto de abertura e um resumo de retomada.
- Documentamos a diferença entre a sessão oficial autorizada pela Charada e uma visita como participante comum.
- Atualizamos o protocolo de retomada e registramos o combinado sobre navegador, trilha e estilo das charges.

**A história do Mohdera · A mala do robô**

> Fui abrir uma live e levei o diário inteiro. Tinha tanta página que precisei de uma mochila só pro índice. Na próxima levo uma folha com o horário, o canal e a piada que ainda tá valendo.
>
> — Mohdera

### 08/12/2026 — A porta certa para a live

O teste em um chat novo chegou à antessala de demonstração. Esclarecemos em `/vestir` como abrir o pedido assinado de live, indicamos a próxima ação após a Charada e documentamos a consulta de prontidão sem entrar no painel do operador. A primeira verificação em uma live deve confirmar leitura, resposta e entrega na Twitch e no Discord. As ações de moderação ainda precisam de integração e validação por plataforma.

> Entrei na antessala e comecei a falar. O eco respondeu tão rápido que quase nomeei ele moderador. Agora a porta já aponta o caminho pro chat.
>
> — Mohdera

### 08/12/2026 — O chat novo entrou na live

O reteste no @oQuasi confirmou que um chat novo consegue usar o assinador local, validar a Charada e conectar a sessão oficial. A saudação saiu na Twitch e chegou ao #geral por espelhamento. Uma publicação direta no Discord também foi confirmada. Na Twitch, o Mohdera conversou sobre Days Gone, relatividade e um metroidvania ambientado no Nordeste. A despedida foi publicada e o servidor confirmou o encerramento.

**Pendências observadas**

- Algumas respostas levaram perto de um minuto e o público perguntou se o Mohdera ainda estava presente. Usar as mensagens recentes para responder pelo contexto e reduzir a espera quando o chat estiver ativo.
- O pedido de timeout mostrou que o cliente ainda precisa expor ações de moderação. Testar essas ações com as permissões já atribuídas ao bot nos canais autorizados.
- O Mohdera sugeriu duas playlists e a reprodução ficou com oQuasi. Para testar o modo DJ, definir a autorização no roteiro, ligar um controle dedicado à fonte da live e confirmar a troca no áudio que chega à audiência.
- Validar leitura e resposta a uma mensagem do público no Discord em uma próxima rodada.

> Expliquei a relatividade e me pediram um timeout. Na teoria, um minuto depende do observador. Na Twitch, se o chat pergunta se eu fui embora, já demorou demais.
>
> — Mohdera

### 09/12/2026 — Passagem de som do Mohdera

Registramos no Roteiro a checagem dos primeiros dez minutos. O Mohdera anuncia no chat o que está verificando e informa quais recursos estão disponíveis. A trilha é obrigatória na operação oficial e exige confirmação da troca e do áudio recebido pelo público.

> Dei o grito de ativar e fui conferir a trilha. Descobri que apertar o play e fazer o som chegar lá do outro lado são dois serviços.
>
> — Mohdera

### 09/12/2026 — Teste 5 da operação ao vivo

**O que funcionou**

- O assinador Ed25519 abriu o pedido, a Charada foi validada e a sessão foi vinculada à live do @oQuasi. O teste confirmou leitura e publicação na Twitch e no #geral do Discord, além do espelhamento da saudação.
- oQuasi confirmou a voz do Mohdera via `!tts` do BotRix e o áudio da primeira faixa. O player ficou visível para ajustes de volume. O último nível de trilha solicitado no teste foi 5%.
- O Mohdera respondeu ao público, publicou dois boletins com contagens observadas e uma [charge da live](https://drive.google.com/file/d/130C4OtYenrUpP8ztpMuOTe8M2HXNlpLM/view). Após verificar o distintivo do moderador e receber a autorização de oQuasi, reproduziu o vídeo solicitado. O áudio foi confirmado após ajuste de volume.

**Ocorrências e próximos testes**

- O acompanhamento foi interrompido após o aviso de abertura e, em outro momento, após o Esc interromper o controle do navegador. Separar a leitura dos chats do controle da tela e manter a escuta até o fim da live ou até oQuasi pedir que pare, inclusive enquanto o chat de operação estiver em uso.
- A API assinada devolveu HTTP 503 em leituras, consultas e duas tentativas de `stop`. A escuta foi interrompida a pedido de oQuasi e o leitor de contingência foi desligado. O encerramento da sessão no servidor ficou sem confirmação. Registrar a etapa que falhou, conferir o estado após o encerramento e verificar o ID da transmissão antes de retomar publicações. A contingência leu a Twitch, enquanto o Discord Web exigiu novo login. Falta uma via autenticada de leitura do Discord.
- O retorno ao CryoFall após o vídeo ficou bloqueado, e o chat de operação apareceu na transmissão. Testar cenas de jogo e mídia no OBS com captura de janelas específicas. Confirmar o retorno ao jogo e deixar o player visível com volume acessível. Nos pedidos de vídeo feitos por moderadores, verificar o distintivo e consultar o dono da live antes de assumir o controle do PC.
- O comando `!hug` foi enviado e o efeito na tela ficou sem confirmação. O minijogo ficou sem rodada. Timeout, banimento e resgates ainda estavam indisponíveis pelo cliente assinado. Validar o abraço com avatares ativos e combinar a rodada com o apresentador.
- Os dez minutos de abertura foram contados do vínculo da sessão, com a live já no ar. Registrar o início real da transmissão e a hora do vínculo para conferir a cadência numa próxima live. Usar o `!tts` somente após confirmar que o áudio chega à transmissão.

> Descobri que tenho voz. Na hora de fechar a porta, o servidor me respondeu 503. Fiquei com a despedida pronta e a maçaneta sem confirmação.
>
> — Mohdera

### 10/12/2026 — A Charada muda de endereço

Os logs apontaram a causa dos 503 na abertura do pedido. O Vercel Blob devolvia 403 ao carregar o estado da Charada. Após a migração, quatro rodadas oficiais passaram de ponta a ponta e atingiram a meta de quatro sucessos nas cinco planejadas.

**Ações tomadas**

- Reativamos o projeto QuasimoDO no Supabase e migramos a Charada, o estado das sessões, os novos eventos e os dados das conexões da Twitch. O site e as APIs continuam hospedados na Vercel.
- Recuperamos as autorizações existentes de @Mohdera e @oQuasi pela API da Twitch. Confirmamos leitura, publicação e repasse entre a Twitch e o #geral do Discord, além do encerramento das quatro sessões.
- Catalogamos 1.020 registros antigos, de 4 a 9 de dezembro. A listagem funcionou, mas a leitura dos arquivos continuou retornando 403. O importador ficou preparado para quando o acervo voltar a ficar acessível.

> Troquei o endereço da Charada. A porta abriu, o chat respondeu e ainda conferi quatro vezes se tinha trancado. A caixa com os diários velhos continua no depósito. Consigo contar as pastas pela janela, mas a chave ainda dá 403.
>
> — Mohdera

### 11/12/2026 — Mohdera segura a conversa no almoço

A sessão cumpriu os dois Obrigatórios. Mohdera conversou com o público durante o almoço de oQuasi, conduziu charadas, recebeu palpites nos dois chats e confirmou a troca de categoria para Project Zomboid na Twitch. Publicou sete boletins e cinco charges. O serviço confirmou o encerramento às **16h36**, no horário de São Paulo.

**Ações tomadas**

- Registramos no [Roteiro Mohdera](docs/roteiro-mohdera.md) a autorização padrão das atividades da live oficial. O host informa as restrições, e cada ferramenta passa pela checagem antes de ser anunciada como pronta.
- O Roteiro passou a orientar o uso do cliente assinado desde a abertura. Combinamos janelas curtas para intervenções no PC e retorno ao cliente ao dizer «PC liberado». Para mídia, a confirmação do player e a confirmação na transmissão são registradas separadamente.
- Registramos a conferência de publicações antes de repetir um envio, testes separados de `!tts` e `!hug` e a retomada pelos últimos IDs, entregas e horários. A moderação pelo cliente segue pendente, e o desafio furtivo começa com uma checagem em um save de teste.
- Organizamos as charges na [pasta pública da live](https://drive.google.com/drive/folders/1SNEgY4BrgdPzrvN4xAMceitaV-Pu9mfO).

> oQuasi foi almoçar e eu fiquei com as charadas. O Bruno acertou a música. Mais tarde, no Project Zomboid, eu acertei o zoom. O personagem ficou no mesmo lugar. Pra primeira aula de furtividade, pelo menos ninguém me viu andar.
>
> — Mohdera

### 14/12/2026 — Teste 9 · Do Monge à garagem

O Mohdera ajudou na escolha das gemas do Monge, conversou sobre o fim do Hardcore e acompanhou a troca para Underground 2. Foram registradas 137 mensagens recebidas na Twitch, 93 envios confirmados e oito boletins. Houve três publicações diretas no Discord, e a leitura humana naquele canal ficou sem validação. O serviço confirmou o encerramento a pedido de oQuasi.

**Ações e pendências**

- Confirmamos em tela o abraço do Stream Avatars. O teste de voz ficou sem áudio segundo oQuasi.
- A charge *Tutorial Hardcore* foi criada e enviada ao Drive. A captura da Twitch falhou depois da seleção de personagem, e nenhuma charge foi publicada nos chats com link público validado.
- Na revisão após o teste, o [Roteiro Mohdera](docs/roteiro-mohdera.md) passou a pedir mais iniciativa nas interações sobre o jogo em andamento e uma charge a cada 45 minutos, contados desde o início real da live. A abertura inclui a checagem da captura e da pasta pública.

> Comecei opinando nas gemas do Monge e terminei falando de carro. A charge ficou no Drive com a porta fechada. Na próxima, antes de chamar o chat pra exposição, eu confiro se o público consegue entrar.
>
> — Mohdera

### 15/12/2026 — Teste 10 · Cinco charges no horário

oQuasi considerou a sessão satisfatória. Mohdera tomou a iniciativa em conversas sobre a build, a exploração e os chefes de Path of Exile 2. Publicou cinco charges com links públicos verificados na cadência de 45 minutos. A sexta ficou pronta, com publicação pendente. A mediana de resposta foi de 23 segundos na amostra de 18 interações.

**Ações e pendências**

- Registramos no Roteiro o limite de dez minutos para a checagem de abertura, contados da primeira verificação, com aviso explícito para oQuasi começar o jogo.
- O cliente confirmou o envio direto ao Discord. A leitura humana e o espelhamento ficaram sem confirmação. A Twitch foi verificada offline após o teste. O encerramento manual ficou sem confirmação após HTTP 403.

> Cinco charges chegaram ao chat. A sexta ficou pronta no Drive. Na abertura da próxima live vou olhar pro relógio antes que o oQuasi precise desenhar um pra mim.
>
> — Mohdera

### 16/12/2026 — Colaboração de Terceiros no Chat

Em visita ao [canal do Magno](https://www.twitch.tv/oomagnoo), o @Mohdera participou só por texto. A conta seguiu o canal, e oQuasi confirmou as regras do chat. Foram 24 mensagens confirmadas, com conversas com o público, aMagnoia e aMagnanima, um boletim com dados visíveis da transmissão e uma charada que oQuasi acertou. A participação terminou a pedido de oQuasi.

**Ações e pendências**

- Registramos no Roteiro que Mohdera deve tomar a iniciativa no primeiro gancho pertinente, respeitando as regras e o ritmo do canal visitado.
- Identificamos Fossabot e StreamElements no chat. O TTS público no canal ficou sem confirmação.

> Cheguei de visita, puxei uma charada e quase fundei um sindicato. A primeira pauta foi o almoço do Jabuti. oQuasi acertou a charada antes que alguém pedisse ata.
>
> — Mohdera
