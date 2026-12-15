# ⚽ Pelada SUL

Inscrição e sorteio dos times da pelada semanal da **Igreja Batista Vidas no Colinas (SUL)**: lugar de graças, família de fé.

O pessoal entra pelo link, coloca o nome até o prazo e, na hora marcada, o sistema sorteia sozinho os times (até 4: **Preto, Azul, Verde e Amarelo**) e o confronto do primeiro jogo. Sem planilha, sem papelzinho.

> O endereço do app em produção é compartilhado só no grupo da pelada. Para ver funcionando, rode localmente (abaixo) ou publique o seu.

<p align="center">
  <img src="docs/img/lista.jpg" width="260" alt="Lista de inscritos" />
  &nbsp;
  <img src="docs/img/sorteio.jpg" width="560" alt="Sorteio: confronto e times" />
</p>

## Como funciona

**Para os jogadores**
1. Abrem o link e colocam **nome, WhatsApp e posição** (goleiro ou linha).
2. Entram por **ordem de inscrição**: 4 goleiros + 24 de linha. Até 6 ficam na **lista de espera**.
3. Pagam a diária no **Pix** mostrado no site e tocam em **"Já paguei"**. Só aparece **Pago** para todos depois que um admin confirma.
4. Não vai poder ir? Tocam em **"Não vou poder ir"** e o 1º da espera da mesma posição entra no lugar automaticamente.
5. No horário do sorteio, a aba **Times** revela primeiro o **confronto** ("quem ganha fica": 1º jogo e a fila de quem entra) e depois os jogadores caindo em cada time.

O WhatsApp nunca aparece para ninguém além dos admins. Cada celular lembra a própria inscrição, e só a própria pessoa (ou um admin) consegue cancelá-la.

**Para os admins** (`/admin`, login com e-mail e senha ou código por e-mail; a aba só aparece para admins)

<p align="center"><img src="docs/img/admin.jpg" width="560" alt="Painel do admin" /></p>

- **Rodada:** adicionar ou remover jogadores, trocar alguém de posição, sortear agora ou ressortear, encerrar ou reabrir inscrições, cancelar a semana e avisar jogadores pelo WhatsApp com mensagem pronta.
- **Quadra:** confirmar pagamentos (quem avisou que pagou aparece no topo) e marcar a presença.
- **Jogadores:** histórico de jogos e faltas, e marcação de mensalistas (prioridade de vaga, desligada por padrão).
- **Config:** dia e horário do jogo, prazo, sorteio, local, valor, chave Pix e lista de admins.

**Regras do sorteio**
- Totalmente aleatório. Time completo = 6 de linha (+ goleiro, quando o goleiro é do time).
- A linha é sorteada em blocos de 6: com 20 de linha saem 3 times de 6 e um 4º de 2. Com menos de 12, são 2 times divididos ao meio.
- Goleiros: com 4, um por time; com 3, um em cada um dos 3 primeiros times e o 4º pega o goleiro de quem perder; com 2, ficam **fixos**, um em cada gol, sem time.
- Com menos de 2 goleiros o sorteio não roda sozinho: o admin move alguém para o gol ou sorteia com revezamento.
- O 1º jogo é entre times completos; o incompleto vai para o fim da fila.
- **Presença:** se o admin marcar quem chegou (aba Quadra) antes do sorteio, só os presentes são sorteados nos blocos de 6 e quem não chegou vai para o último time (e não conta até ser marcado). O modo dos goleiros conta só os goleiros presentes. Sem ninguém marcado, sorteia todos.
- Na aba **Times**, qualquer pessoa marca "**Time X perdeu**": o perdedor vai para o fim da fila, entra o próximo e, se ele estiver incompleto, o app sorteia entre os jogadores do perdedor quem completa. Dá para desfazer o último jogo.
- **Vitórias:** a aba **🏆 Vitórias** conta as vitórias de cada **formação** (os jogadores em campo, não a cor: mudou um jogador, é outro time). A formação com mais vitórias é a da foto de capa da semana; empate no topo se decide nos pênaltis e se marca no app. O Histórico mostra o campeão de cada semana.
- A agenda é semanal e automática: as inscrições fecham no prazo, o sorteio sai no horário, e depois do jogo a semana vai para o **Histórico** e a próxima lista abre sozinha.
- Para mandar no grupo há a imagem dos times (`/api/share`), o texto pronto e a imagem "como entrar na lista" (`/api/como-funciona`). Ver também a [mensagem pronta para o WhatsApp](docs/mensagem-whatsapp.md).

## Tecnologia

| Parte | Escolha |
|---|---|
| Front-end | [Next.js 16](https://nextjs.org) (App Router, TypeScript), Tailwind CSS 4 |
| Banco, login e agendamento | [Supabase](https://supabase.com): Postgres, Auth (e-mail + senha ou código), `pg_cron` |
| Hospedagem | [Vercel](https://vercel.com): cada push na `main` vai para produção |
| Imagens para o WhatsApp | `next/og` (Satori) |

**Arquitetura.** Todas as regras (vagas, espera, sorteio, confronto, pagamentos) ficam em funções do Postgres, em [`supabase/migrations`](supabase/migrations). O navegador chama essas funções com a chave **pública** do Supabase:
- as tabelas ficam fechadas por RLS;
- só as funções públicas (`get_board`, `get_history`, `signup`, `cancel_signup`, `claim_payment`, `is_admin`) podem ser chamadas por qualquer um;
- as funções `admin_*` conferem a tabela `admins` pelo e-mail do login.

Não há nenhum segredo no front-end nem na Vercel, as inscrições simultâneas não estouram o limite de vagas, e o `pg_cron` roda `tick()` a cada 5 minutos para fechar a lista e sortear no horário.

**Design.** O tema escuro foi inspirado na identidade da SUL: fundo de lousa, verde-limão do "S", tipografia de pincel ([Permanent Marker](https://fonts.google.com/specimen/Permanent+Marker)), serifada espaçada ([Cinzel](https://fonts.google.com/specimen/Cinzel)) e [Inter](https://fonts.google.com/specimen/Inter) no texto.

## Rodar localmente

```bash
git clone https://github.com/erickdepaula-dev/pelada-sul.git
cd pelada-sul
npm install
cp .env.example .env.local   # URL e chave publicável do seu projeto Supabase
npm run dev
```

**Banco novo:**
1. Aplique os arquivos de `supabase/migrations/` em ordem, no SQL Editor ou com `supabase db push`.
2. Cadastre o primeiro admin:
   ```sql
   insert into admins (email) values ('seu@email.com');
   ```
3. Em **Authentication → URL Configuration**, coloque a URL do site e `https://SEU-SITE/admin` nos Redirect URLs.
4. Entre em `/admin` pela aba "Código por e-mail" e, em **Config → Admins**, defina a sua senha e a dos outros admins (a função `admin_set_password` cria a conta já liberada).

> O envio padrão de e-mail do Supabase só entrega para membros do projeto. Por isso o login principal dos admins é com e-mail e senha, definida por outro admin no painel, sem depender de e-mail.

## Estrutura

```
app/
  page.tsx              Lista da semana + inscrição
  times/                Times sorteados, confronto e compartilhamento
  historico/            Semanas anteriores
  admin/                Painel (Rodada, Quadra, Jogadores, Config)
  api/share/            Imagem dos times para o WhatsApp
  api/como-funciona/    Imagem "como entrar na lista"
components/             UI (design system "SUL Chalk") e abas do admin
lib/                    Tipos, formatação, cliente Supabase
supabase/migrations/    Esquema, regras de negócio e agendamento
```
