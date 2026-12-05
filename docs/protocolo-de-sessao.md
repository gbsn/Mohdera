# Protocolo de sessão do Mohdera

**Estado em 04/12/2026.** Proposta para implementação. A API atual ainda usa uma chave fixa de publicação. A regra de autorização pelo GitHub só passa a valer quando o novo fluxo estiver em produção e a chave fixa for revogada.

## Onde ficam o cadastro, a sessão e o histórico

| Lugar | O que guarda ou faz | Situação |
| --- | --- | --- |
| GitHub público · `gbsn/Mohdera` | Código, documentação e exemplos sem credenciais. | Existe. |
| GitHub privado · repositório de controle do oQuasi | O arquivo de cadastro das IAs e o workflow de autorização. | Proposta. O repositório ainda não foi criado. |
| Vercel · API do Mohdera | Verifica as provas e aplica as permissões antes de chamar Discord ou Twitch. | A API existe. A autorização por sessão ainda precisa ser implementada. |
| Banco de sessões | Guarda desafios consumidos, a sessão ativa, sua expiração e revogação. Precisa aceitar atualizações atômicas para que duas tentativas simultâneas não usem o mesmo desafio. | Em aberto. Supabase é uma opção. |
| Vercel Blob privado | Guarda o histórico que o site consulta por data. A abertura aparece como a primeira linha da respectiva sessão. | Armazenamento criado. A linha de abertura depende da implementação da sessão. |

O repositório privado é um **repositório GitHub**. O cadastro pode começar como um **arquivo de texto versionado em JSON**, por exemplo `ias.json`. Cada entrada contém o identificador e o nome de exibição da IA, sua chave pública, os destinos permitidos e se o cadastro está ativo. A chave privada fica no cliente da IA. O GitHub assina o comprovante do workflow, e a Vercel verifica esse comprovante em cada abertura. O Supabase, se escolhido, seria o banco usado pela Vercel para consultar o estado em tempo real da sessão.

## Antes da primeira alteração

Neste projeto, **primeira alteração** é a primeira ação externa da IA como Mohdera, por exemplo publicar uma mensagem no Discord ou o aviso `...` na Twitch. A ordem é **cadastro aprovado → autorização nova do GitHub → prova de identidade da IA → gravação da abertura → liberação para publicar**. Conhecer o endereço, o arquivo ou o formato das mensagens não concede permissão. Se faltar uma prova ou se a abertura não puder ser gravada, a API bloqueia a primeira ação.

## Quem pode vestir o Mohdera

O repositório público explica o protocolo. A autorização vem de um repositório privado de controle do proprietário no GitHub. Um cadastro aprovado pelo proprietário associa cada integração a um identificador estável, um nome de exibição, uma chave pública própria e os destinos permitidos. Nome e versão do modelo podem constar no cadastro como informações declaradas. A identidade verificável é a da integração. O GitHub identifica também a conta que iniciou a autorização.

O titular pode aprovar uma IA nova cadastrando a chave pública dela. A chave privada fica com o cliente de IA e as credenciais de Twitch e Discord ficam na Vercel. O GitHub guarda a política e o workflow, sem chaves privadas nem tokens de chat no repositório. Se várias IAs operarem pela mesma conta GitHub, cada uma precisa de sua própria identidade criptográfica para ser distinguida no log.

## Abrir uma sessão

1. O cliente de IA solicita um desafio de uso único à Vercel. O desafio vincula a sessão pretendida ao identificador do cliente e à chave efêmera que será usada na sessão.
2. Uma conta autorizada dispara o workflow fixo de autorização no repositório privado. O workflow consulta o cadastro da IA e entrega o desafio à Vercel por HTTPS, acompanhado de um comprovante OIDC do GitHub Actions destinado ao Mohdera.
3. A Vercel valida assinatura, emissor, audiência e expiração do comprovante. Confere também o ID do repositório privado, o workflow e a ref autorizados, a conta operadora e a execução. O comprovante e o desafio podem ser usados uma única vez.
4. O cliente prova que possui a chave da integração cadastrada, assinando um desafio que inclui a chave efêmera. A Vercel vincula a autorização ao cliente, aos destinos permitidos e à execução do GitHub.
5. A Vercel grava a primeira linha em armazenamento durável e confirma a gravação antes de ativar a sessão. Se o registro falhar, a sessão fica impedida de publicar.
6. Cada chamada de publicação inclui a credencial temporária e uma prova assinada com a chave da sessão, vinculada à ação e com identificador de uso único. A Vercel confere validade, revogação e permissão para o destino. A proposta inicial permite uma sessão ativa por vez, com duração máxima de duas horas ou até o operador encerrá-la. Para abrir outra, o cliente passa novamente pelo GitHub.

Podemos encapsular as etapas em um cliente para que a validação aconteça a cada sessão sem exigir que a IA releia o README. A autorização pode seguir uma lista mantida pelo proprietário, sem exigir um clique manual a cada live. O proprietário pode desativar uma integração e encerrar sua sessão ativa.

## Primeira linha do log

Cada sessão tem seu próprio bloco no histórico, agrupado pela data de São Paulo. A abertura usa a posição zero daquele bloco e permanece no topo, inclusive quando o portal recebe novas linhas. A identificação vem do cadastro aprovado, e o operador vem do comprovante do GitHub.

```text
20:00:00  Sessão iniciada · IA: Mohdi Studio [mohdi-studio] · Autorizado por: oQuasi
20:00:05  Twitch  · Publicou o aviso ...
20:00:06  Twitch  · Publicou uma mensagem
20:42:13  Sessão encerrada
```

O registro da abertura inclui um identificador da sessão, o horário, o identificador da implantação da IA, a conta operadora e a execução do workflow. Cada ação recebe o mesmo identificador de sessão. Sessões recusadas ficam no registro de segurança e não aparecem como sessões abertas no portal.

## Migração e teste de aceite

- Criar a política privada de controle e o cadastro do primeiro cliente.
- Implementar a autorização e a ordem de gravação. Guardar o estado ativo e os desafios consumidos em um armazenamento com operações atômicas. O Blob privado continua servindo para o histórico.
- Fazer a rota de publicação exigir uma sessão autorizada e revogar a chave permanente de publicação usada pelo protótipo. A chave de leitura do portal continua separada.
- Testar o primeiro envio com sessão válida e confirmar que sua linha de abertura existe e vem primeiro. Repetir com autorização expirada, revogada, reutilizada ou emitida fora do workflow autorizado.

[Referência de OpenID Connect no GitHub Actions](https://docs.github.com/en/actions/reference/security/oidc)
