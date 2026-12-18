# Ontologia de Trajetos Narrativos Temáticos

Materiais suplementares para avaliação da ontologia TNT e de sua aplicação experimental na representação de uma narrativa curatorial com objetos culturais digitais. Os materiais correspondem ao recorte apresentado no diagrama do artigo.

O TNT Cinema e Memória da Primeira Guerra Mundial reúne onze objetos culturais, onze interpretações narrativas curatoriais e 39 articulações narrativo-curatoriais. O corpus preparado contém 7.748 registros de objetos recuperados da Europeana.

## Organização dos arquivos

| Pasta | Conteúdo |
| --- | --- |
| [RDF/TBox](RDF/TBox/ontologia.ttl) | O arquivo `ontologia.ttl` declara dez classes próprias, duas classes reutilizadas da PROV-O (`prov:Entity` e `prov:Agent`), 30 propriedades de objeto e 28 propriedades de dados, incluindo propriedades externas reutilizadas. |
| [RDF/ABox](RDF/ABox/) | Quatro arquivos Turtle: `ABoxObjetos.ttl`, `ABoxTNT.ttl`, `ABoxInterpretacoes.ttl` e `ABoxArticulacoes.ttl`. Representam os objetos e suas entidades associadas, o trajeto, as interpretações e as articulações. |
| [RDF/CBox](RDF/CBox/VocabulariosControlados.ttl) | Camada de categorias e vocabulários controlados (*Categorical Box*), com três esquemas SKOS: `WWIThemeScheme` (214 conceitos), `WWIRightsScheme` (14 conceitos) e `TNTArticulationScheme` (treze conceitos). |
| `Planilhas de dados curados` | Quatro CSV: `OCD.csv` (7.748 linhas e 31 colunas), `TNT.csv` (uma linha e catorze colunas), `Interpretacoes.csv` (onze linhas e onze colunas) e `Articulacoes.csv` (39 linhas e treze colunas). As contagens de linhas não incluem os cabeçalhos. |
| [Arquivos individuais JSON](<Arquivos individuais JSON/>) | 78 respostas paginadas da Search API da Europeana, contendo os 7.748 registros do corpus. São arquivos por página de resultados, não um arquivo por objeto. Os valores da chave de API foram removidos para publicação. |
| `Planilhas auditáveis para uso de IA` | Três CSV que documentam a criação e revisão de trinta categorias histórico-temáticas, a associação dos objetos a essas categorias e 68 candidatos à composição do trajeto. |
| [Consultas SPARQL](<Consultas SPARQL/ConsultasSPARQL.md>) | Catorze questões de competência com suas consultas. Inclui os resultados fornecidos das execuções no GraphDB para QC1–QC5 e QC7–QC14; a QC6 apresenta a delimitação da demonstração no protótipo. |
| [Tecnologias utilizadas](<Tecnologias utilizadas/README.md>) | Ferramentas, linguagens, padrões e recursos semânticos utilizados no artigo, com suas finalidades e documentação oficial. |
| [Diagrama](<Diagrama/Diagrama TNT artigo.png>) | Imagem PNG do modelo conceitual utilizado no artigo. |
| [Interpretações do TNT Cinema e Memória](<Interpretações do TNT Cinema e Memória/CinemaEMemoria.md>) | Introdução, quadro dos onze objetos, interpretações integrais, fontes consultadas e encerramento do TNT. Permite a leitura sem depender dos códigos ou dos arquivos RDF; não inclui as 39 articulações e suas justificativas. |
| [Organização hierárquica dos tipos de articulação narrativo-curatorial](<Organização hierárquica dos tipos de articulação narrativo-curatorial/OrganizacaoDosTiposDeArticulacao.md>) | Quadro dos treze conceitos do vocabulário de articulações, com conceitos superiores, definições e exemplos de aplicação ou possibilidades ilustrativas. As definições reproduzem o SKOS canônico. |

A pasta `RDF` reúne os seis arquivos RDF serializados em Turtle (`.ttl`), organizados em três componentes: TBox, que declara a estrutura ontológica (`TBox/ontologia.ttl`); CBox (*Categorical Box*), que reúne os três vocabulários controlados em SKOS (`CBox/VocabulariosControlados.ttl`); e ABox, que registra as instâncias e suas relações. As planilhas, consultas e demais materiais de apoio permanecem fora dessa pasta.

Neste repositório, CBox designa uma separação organizacional e conceitual pela função classificatória dos vocabulários, não um novo tipo de entidade RDF: os conceitos SKOS continuam representados como indivíduos RDF. O SKOS é a referência canônica das definições dos tipos de articulação; o quadro em Markdown é um suporte de leitura.

## Respostas da Search API da Europeana

Os arquivos `WWI-propaganda_001.json` a `WWI-propaganda_078.json`, na pasta `Arquivos individuais JSON`, preservam as respostas da Search API utilizadas na preparação do corpus: 77 páginas contêm cem registros cada, e a última contém 48. Os 7.748 identificadores distintos em `items[].id` correspondem aos identificadores da coluna `sourceRecordIdentifier` de `OCD.csv`.

Para publicação, a chave foi substituída por `[CHAVE_API_REMOVIDA_PARA_PUBLICACAO]` no campo `apikey`, no parâmetro `wskey` das URLs e nos parâmetros de rastreamento que também a continham. Nas URLs, o marcador aparece codificado como `%5BCHAVE_API_REMOVIDA_PARA_PUBLICACAO%5D`. Os demais valores foram preservados; as URLs sanitizadas que exigem autenticação não são requisições prontas para execução sem uma chave própria.

O campo `totalResults` foi mantido conforme recebido: o primeiro arquivo informa 278.386 resultados, e os demais informam 8.048. Esses valores não representam a quantidade de registros disponibilizados nesta pasta, que é de 7.748, conferida pela correspondência com `OCD.csv`; os arquivos, isoladamente, não permitem determinar a causa dessa divergência.

## Uso no GraphDB

1. Crie um repositório vazio, exclusivo para os materiais do artigo. Nas execuções documentadas foi utilizado o repositório `artigo_TNT`, com o ruleset `RDFS-Plus (Optimized)`.
2. Importe os seis arquivos Turtle abaixo no mesmo repositório, no grafo padrão, para executar as consultas sem ajustes de grafos.

```text
RDF/TBox/ontologia.ttl
RDF/CBox/VocabulariosControlados.ttl
RDF/ABox/ABoxObjetos.ttl
RDF/ABox/ABoxTNT.ttl
RDF/ABox/ABoxInterpretacoes.ttl
RDF/ABox/ABoxArticulacoes.ttl
```

3. Abra [ConsultasSPARQL.md](<Consultas SPARQL/ConsultasSPARQL.md>) e copie o bloco de uma consulta, incluindo seus prefixos, para o editor SPARQL do GraphDB. Não cole o documento inteiro.
4. Execute a consulta e compare a tabela retornada com o resultado documentado. Os identificadores nos blocos `VALUES` selecionam o trajeto, os objetos ou as construções curatoriais utilizados em cada exemplo.

As planilhas CSV permitem conferir os dados tabulares, e os JSON permitem examinar os metadados recebidos da Europeana. Não é necessário importar os CSV ou os JSON para executar as consultas sobre os arquivos Turtle. O repositório disponibiliza arquivos para execução em ambiente próprio, não um serviço público de consulta.

## Representação e limites

- As interpretações registram a leitura de um objeto no contexto do trajeto. As articulações relacionam dois objetos, com tipo, justificativa e informações de proveniência.
- A responsabilidade pelas interpretações e articulações é representada por `prov:Agent`, as atribuições por `prov:wasAttributedTo`, as derivações por `prov:wasDerivedFrom` e as datas de criação por `dcterms:created`. Essa função de responsabilidade não se confunde com a contextualização dos objetos por `tnt:Agent`.
- A proveniência distingue fontes diretas das articulações e fontes das interpretações utilizadas em sua elaboração. Recuperar as fontes de uma interpretação não significa que todas tenham fundamentado diretamente cada articulação da qual ela participa.
- As cardinalidades apresentadas no diagrama são propostas, não implementadas como restrições OWL na TBox.
- Apenas um TNT está materializado. A QC6 exige comparar articulações entre narrativas distintas; essa possibilidade não foi demonstrada empiricamente no protótipo.
- As planilhas incluem identificadores e campos auxiliares de mapeamento. A coluna `provenanceNote`, em `Articulacoes.csv`, é documentação textual complementar da fundamentação das articulações, não uma propriedade da ontologia nem um campo convertido em RDF.

## Versão para avaliação

O responsável pela curadoria é representado pelo identificador pseudonimizado `curador_001`. As IRIs locais utilizam a base neutra `https://example.org/tnt/`, aplicada também às referências nas planilhas e consultas. Essas IRIs identificam recursos desta versão e não indicam um serviço disponível nesse endereço.

As relações de atribuição e derivação foram preservadas para permitir o exame da proveniência sem divulgar a identidade pessoal responsável pela curadoria. As referências documentais externas permanecem como fontes para conferência.

## Direitos dos objetos culturais

As declarações de direitos recebidas nos metadados estão registradas nos dados. A presença de um registro neste repositório não concede autorização para reproduzir o objeto cultural ou sua realização digital. Consulte as condições indicadas para cada recurso e por sua instituição provedora.
