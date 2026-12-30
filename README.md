# A&L Gestão Financeira

Português | [English](README.en.md)

Um sistema para casais controlarem o dinheiro juntos: o que é meu, o que é seu e o que é nosso.

### ▶ [Entrar na demonstração](https://arthuroliveira-ctrl.github.io/A-L-gestao-financeira/?demo)

Abre direto no navegador, sem cadastro. Pode lançar, editar e apagar à vontade: os dados são fictícios e voltam ao início quando a página recarrega.

<a href="https://arthuroliveira-ctrl.github.io/A-L-gestao-financeira/?demo"><img src="docs/computador.png" width="740" alt="Painel individual no computador, no tema escuro"></a>

<p>
  <img src="docs/painel-nos.png" width="240" alt="Painel do casal, com a soma dos dois e a parte de cada um">
  <img src="docs/despesas.png" width="240" alt="Lista de despesas no tema escuro">
  <img src="docs/meta.png" width="240" alt="Plano da meta do casal, em cinco passos">
</p>

## Por que existe

Larissa e eu queríamos juntar dinheiro e não estávamos conseguindo fazer isso de forma manual. Criei este sistema para acompanhar nossa renda, nossos gastos e nossos investimentos, e para planejar as metas em conjunto.

## O que faz

- **Três visões:** Eu, parceiro (só leitura) e Nós.
- **Receitas e despesas** por categoria, com lançamentos que se repetem todo mês.
- **Contas divididas**, com o acerto de quem deve a quem.
- **Investimentos**, com saldo, rendimento e resgates.
- **Metas com plano:** quanto guardar por mês, onde aplicar e quando revisar.

As simulações são educativas e não são recomendação de investimento.

## Como foi feito

| Parte | Tecnologia |
|---|---|
| Front-end | HTML, CSS e JavaScript puros |
| Back-end e banco de dados | Supabase (PostgreSQL), com login do Google |
| Publicação e testes | GitHub Pages e GitHub Actions |
| Taxas de juros | Banco Central, atualizadas todo dia |

Arquitetura, segurança, modelo de dados e como instalar: **[documentação técnica](docs/tecnico.md)**.
