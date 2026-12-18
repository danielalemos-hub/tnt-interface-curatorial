const DATA_FILES = {
  tnt: 'fontes/TNT.csv',
  articulations: 'fontes/Articulacoes.csv',
  cinema: 'fontes/CinemaEMemoria.md',
  readme: 'fontes/README.md'
};

const TYPE_INFO = {
  ChronologicalSequence: { label: 'Sequência cronológica', color: getCssVar('--type-chronologicalsequence') },
  SharedTheme: { label: 'Tema compartilhado', color: getCssVar('--type-sharedtheme') },
  AlternativePerspective: { label: 'Perspectiva alternativa', color: getCssVar('--type-alternativeperspective') },
  ContentDeepening: { label: 'Aprofundamento de conteúdo', color: getCssVar('--type-contentdeepening') },
  SharedLocation: { label: 'Local compartilhado', color: getCssVar('--type-sharedlocation') },
  HistoricalRecapitulation: { label: 'Recapitulação histórica', color: getCssVar('--type-historicalrecapitulation') },
  HistoricalContinuity: { label: 'Continuidade histórica', color: getCssVar('--type-historicalcontinuity') },
  SharedContentRepresentation: { label: 'Representação compartilhada de conteúdo', color: getCssVar('--type-sharedcontentrepresentation') },
  SharedCinematicFormat: { label: 'Formato cinematográfico compartilhado', color: getCssVar('--type-sharedcinematicformat') }
};

const state = {
  loaded: false,
  tnt: null,
  objects: [],
  objectMap: new Map(),
  articulations: [],
  articulationMap: new Map(),
  articulationsBySource: new Map(),
  articulationsByTarget: new Map(),
  articulationTypeKeys: Object.keys(TYPE_INFO),
  currentObjectId: null,
  currentArticulationId: null,
  articulationSearch: '',
  activeTypeFilters: new Set(Object.keys(TYPE_INFO)),
  typeFilterAllMode: true,
  graphSelectedIds: new Set(),
  graphMode: 'simple',
  cy: null,
  readmeText: ''
};

const els = {};

function getCssVar(name) {
  if (typeof document === 'undefined') return '';
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/`/g, '&#96;');
}

function inlineMarkdown(text) {
  const escaped = escapeHtml(text);
  return escaped
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => `<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

function paragraphsHtml(text) {
  return String(text || '')
    .trim()
    .split(/\n\s*\n/)
    .filter(Boolean)
    .map(paragraph => `<p>${inlineMarkdown(paragraph.replace(/\n+/g, ' ').trim())}</p>`)
    .join('');
}

function normalizeWhitespace(text) {
  return String(text || '').replace(/\r\n/g, '\n').trim();
}

function csvToRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === ',') {
      row.push(field);
      field = '';
      i += 1;
      continue;
    }
    if (ch === '\r') {
      i += 1;
      continue;
    }
    if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter(r => !(r.length === 1 && r[0] === ''));
}

function csvToObjects(text) {
  const rows = csvToRows(normalizeWhitespace(text));
  const headers = rows.shift();
  return rows.map(values => {
    const entry = {};
    headers.forEach((header, index) => {
      entry[header] = values[index] ?? '';
    });
    return entry;
  });
}

function splitSemicolonList(value) {
  return String(value || '')
    .split(';')
    .map(v => v.trim())
    .filter(Boolean);
}

function typeKeyFromUri(uri) {
  if (!uri) return '';
  const clean = String(uri).replace(/\/+$/, '');
  return clean.split('/').pop();
}

function typeLabel(key) {
  return TYPE_INFO[key]?.label || key;
}

function typeColor(key) {
  return TYPE_INFO[key]?.color || '#6c7a86';
}

function parseUrlFromItem(text) {
  const match = String(text).match(/<([^>]+)>/) || String(text).match(/(https?:\/\/\S+)/);
  if (match) return match[1] || match[0];
  return '';
}

function parseSourceItem(text) {
  const url = parseUrlFromItem(text);
  const label = String(text).replace(/<[^>]+>/g, '').replace(/https?:\/\/\S+/g, '').trim();
  return {
    url,
    label: label || url || text
  };
}

function parseSourcesSection(raw) {
  const groups = [];
  let current = null;
  const lines = normalizeWhitespace(raw).split('\n');
  for (const originalLine of lines) {
    const line = originalLine.trim();
    if (!line) continue;
    if (/^\*\*.+\*\*$/.test(line)) {
      current = { title: line.slice(2, -2), items: [] };
      groups.push(current);
      continue;
    }
    if (line.startsWith('- ')) {
      if (!current) continue;
      current.items.push(parseSourceItem(line.slice(2).trim()));
      continue;
    }
    if (current && current.items.length) {
      current.items[current.items.length - 1].label += ` ${line}`;
    }
  }
  return groups;
}

function parseCinemaMarkdown(text) {
  const normalized = normalizeWhitespace(text);
  const headingRegex = /^##\s+(\d+)\.\s+(.+)$/gm;
  const headings = [...normalized.matchAll(headingRegex)];
  const objectsById = new Map();
  const sections = [];
  for (let index = 0; index < headings.length; index += 1) {
    const match = headings[index];
    const next = headings[index + 1];
    const start = match.index + match[0].length;
    const end = next ? next.index : normalized.length;
    const block = normalized.slice(start, end).trim();
    const title = match[2].trim();
    const objectId = (block.match(/\*\*Identificador do objeto:\*\*\s*`([^`]+)`/) || [])[1] || '';
    const date = (block.match(/\*\*Datação:\*\*\s*([^\n]+)/) || [])[1] || '';
    const introIndex = block.indexOf('### Interpretação curatorial');
    const sourcesIndex = block.indexOf('### Fontes consultadas');
    const interpretation = introIndex >= 0 && sourcesIndex >= 0
      ? block.slice(introIndex + '### Interpretação curatorial'.length, sourcesIndex).trim()
      : '';
    const sourcesRaw = sourcesIndex >= 0
      ? block.slice(sourcesIndex + '### Fontes consultadas'.length).trim()
      : '';
    const sourceGroups = parseSourcesSection(sourcesRaw);
    const section = {
      order: Number(match[1]),
      title,
      objectId,
      date,
      interpretation,
      interpretationHtml: paragraphsHtml(interpretation),
      sourceGroups
    };
    if (objectId) {
      objectsById.set(objectId, section);
    }
    sections.push(section);
  }
  return { sections, objectsById };
}

function normalizeTnt(row) {
  return {
    ...row,
    connectedObjectIds: splitSemicolonList(row.connectedObjectIds),
    narrativeThemeUris: splitSemicolonList(row.narrativeThemeUris),
    relatedAgentIds: splitSemicolonList(row.relatedAgentIds),
    relatedPlaceIds: splitSemicolonList(row.relatedPlaceIds),
    relatedEventIds: splitSemicolonList(row.relatedEventIds),
    timeSpanIds: splitSemicolonList(row.timeSpanIds)
  };
}

function normalizeArticulation(row) {
  const typeKey = typeKeyFromUri(row.articulationType);
  return {
    ...row,
    typeKey,
    typeLabel: typeLabel(typeKey),
    sourceObjectTitle: '',
    targetObjectTitle: '',
    derivedFromUris: [row.derivedFromUri1, row.derivedFromUri2, row.derivedFromUri3, row.derivedFromUri4].filter(Boolean)
  };
}

function titleCaseInput(text) {
  return String(text || '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatCompactId(id) {
  return `<code>${escapeHtml(id)}</code>`;
}

function formatInternalList(items, renderItem) {
  if (!items.length) return '<p class="muted">Não informado.</p>';
  return `<ul>${items.map(renderItem).join('')}</ul>`;
}

function objectById(id) {
  return state.objectMap.get(id);
}

function articulationById(id) {
  return state.articulationMap.get(id);
}

function getLinkedArticulations(objectId) {
  return {
    outgoing: state.articulationsBySource.get(objectId) || [],
    incoming: state.articulationsByTarget.get(objectId) || []
  };
}

function displayObjectLabel(id) {
  const obj = objectById(id);
  return obj ? `${obj.order}. ${obj.title}` : id;
}

function objectShortLabel(id) {
  const obj = objectById(id);
  return obj ? obj.title : id;
}

function setStatus(message, isError = false) {
  els.loadStatus.textContent = message;
  els.loadStatus.classList.toggle('is-error', isError);
}

function ensureSelectionExists() {
  if (!state.graphSelectedIds.size) {
    state.objects.forEach(obj => state.graphSelectedIds.add(obj.objectId));
  }
}

function renderOverview() {
  const tnt = state.tnt;
  const objectList = tnt.connectedObjectIds.map(id => {
    const obj = objectById(id);
    return `<li><strong>${escapeHtml(obj?.title || id)}</strong> <span class="muted">(${escapeHtml(id)})</span></li>`;
  }).join('');

  els.tntOverview.innerHTML = `
    <div class="prose">
      <p><span class="pill">ID</span> ${formatCompactId(tnt.narrativeId)}</p>
      <h3>${escapeHtml(tnt.narrativeTitle)}</h3>
      <p><strong>Pergunta curatorial:</strong> ${inlineMarkdown(tnt.narrativeQuestion)}</p>
      <h4>Descrição</h4>
      ${paragraphsHtml(tnt.narrativeDescription)}
      <h4>Justificativa</h4>
      ${paragraphsHtml(tnt.narrativeRationale)}
      <h4>Critérios de inclusão</h4>
      ${paragraphsHtml(tnt.narrativeInclusionCriteria)}
      <h4>Introdução</h4>
      ${paragraphsHtml(tnt.narrativeIntroduction)}
      <h4>Conclusão</h4>
      ${paragraphsHtml(tnt.narrativeConclusion)}
      <h4>Objetos conectados</h4>
      <ol>${objectList}</ol>
      <h4>URIs temáticas</h4>
      ${formatInternalList(tnt.narrativeThemeUris, item => `<li><code>${escapeHtml(item)}</code></li>`)}
      <h4>Agentes relacionados</h4>
      ${formatInternalList(tnt.relatedAgentIds, item => `<li><code>${escapeHtml(item)}</code></li>`)}
      <h4>Lugares relacionados</h4>
      ${formatInternalList(tnt.relatedPlaceIds, item => `<li><code>${escapeHtml(item)}</code></li>`)}
      <h4>Eventos relacionados</h4>
      ${formatInternalList(tnt.relatedEventIds, item => `<li><code>${escapeHtml(item)}</code></li>`)}
      <h4>Intervalos temporais</h4>
      ${formatInternalList(tnt.timeSpanIds, item => `<li><code>${escapeHtml(item)}</code></li>`)}
    </div>
  `;
}

function renderObjectNav() {
  els.objectNav.innerHTML = state.objects.map(obj => `
    <button type="button" class="object-item ${obj.objectId === state.currentObjectId ? 'is-active' : ''}" data-object-id="${escapeAttr(obj.objectId)}">
      <div class="object-item__meta">${escapeHtml(obj.order)} · ${escapeHtml(obj.date)}</div>
      <div class="object-item__title">${escapeHtml(obj.title)}</div>
      <div class="small-meta">${escapeHtml(obj.objectId)}</div>
    </button>
  `).join('');
}

function renderObjectDetail() {
  const obj = objectById(state.currentObjectId);
  if (!obj) {
    els.objectDetail.innerHTML = '<p>Objeto não encontrado.</p>';
    return;
  }
  const linked = getLinkedArticulations(obj.objectId);
  const prev = state.objects[obj.order - 2] || null;
  const next = state.objects[obj.order] || null;
  const renderArtChip = (art, direction, counterpartId) => {
    const counterpart = objectById(counterpartId);
    return `
      <button type="button" class="articulation-chip ${state.currentArticulationId === art.articulationId ? 'is-active' : ''}" data-articulation-id="${escapeAttr(art.articulationId)}">
        <div class="small-meta">${escapeHtml(direction)} · ${escapeHtml(art.articulationId)}</div>
        <div><strong>${escapeHtml(art.typeLabel)}</strong></div>
        <div class="small-meta">${escapeHtml(counterpart?.title || counterpartId)}</div>
      </button>
    `;
  };
  els.objectDetail.innerHTML = `
    <div class="prose">
      <div class="tag-row">
        <span class="pill">Objeto ${escapeHtml(String(obj.order).padStart(2, '0'))}</span>
        <span class="pill">${escapeHtml(obj.date)}</span>
        <span class="pill">${escapeHtml(obj.objectId)}</span>
      </div>
      <h2>${escapeHtml(obj.title)}</h2>
      <div class="graph-actions">
        <button type="button" class="button button--secondary" data-action="graph-focus-object" data-object-id="${escapeAttr(obj.objectId)}">Ver no grafo</button>
        <button type="button" class="button button--secondary" data-action="object-prev" ${prev ? `data-object-id="${escapeAttr(prev.objectId)}"` : 'disabled'}>Anterior</button>
        <button type="button" class="button button--secondary" data-action="object-next" ${next ? `data-object-id="${escapeAttr(next.objectId)}"` : 'disabled'}>Próximo</button>
      </div>
      <div class="grid-2" style="margin-top:1rem">
        <div class="callout">
          <h3>Registro Europeana</h3>
          <p><a href="${escapeAttr(obj.europeanaUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(obj.europeanaUrl)}</a></p>
        </div>
        <div class="callout">
          <h3>Realização digital observada</h3>
          <p><a href="${escapeAttr(obj.digitalUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(obj.digitalUrl)}</a></p>
        </div>
      </div>
      <h3>Interpretação curatorial integral</h3>
      ${obj.interpretationHtml}
      <h3>Fontes consultadas</h3>
      ${obj.sourceGroups.map(group => `
        <div class="source-group">
          <h4>${escapeHtml(group.title)}</h4>
          <ul>
            ${group.items.map(item => {
              if (!item.url) return `<li>${escapeHtml(item.label)}</li>`;
              return `<li><a href="${escapeAttr(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.label)}</a></li>`;
            }).join('')}
          </ul>
        </div>
      `).join('')}
      <h3>Articulações saindo deste objeto</h3>
      <div class="stack">
        ${linked.outgoing.length ? linked.outgoing.map(art => renderArtChip(art, 'Saída', art.targetObjectId)).join('') : '<p class="muted">Nenhuma articulação de saída.</p>'}
      </div>
      <h3>Articulações chegando a este objeto</h3>
      <div class="stack">
        ${linked.incoming.length ? linked.incoming.map(art => renderArtChip(art, 'Entrada', art.sourceObjectId)).join('') : '<p class="muted">Nenhuma articulação de entrada.</p>'}
      </div>
    </div>
  `;
}

function renderObjectLinks() {
  const obj = objectById(state.currentObjectId);
  if (!obj) {
    els.objectLinks.innerHTML = '<p class="muted">Nenhum objeto selecionado.</p>';
    return;
  }
  const linked = getLinkedArticulations(obj.objectId);
  const renderCompactArt = (art, direction, counterpartId) => {
    const counterpart = objectById(counterpartId);
    return `
      <button type="button" class="articulation-chip ${art.articulationId === state.currentArticulationId ? 'is-active' : ''}" data-articulation-id="${escapeAttr(art.articulationId)}">
        <div class="small-meta">${escapeHtml(direction)} · ${escapeHtml(art.articulationId)}</div>
        <div><strong>${escapeHtml(art.typeLabel)}</strong></div>
        <div class="small-meta">${escapeHtml(counterpart?.title || counterpartId)}</div>
      </button>
    `;
  };
  els.objectLinks.innerHTML = `
    <div>
      <h4>Saídas</h4>
      <div class="stack">
        ${linked.outgoing.length ? linked.outgoing.map(art => renderCompactArt(art, 'Saída', art.targetObjectId)).join('') : '<p class="muted">Sem saídas.</p>'}
      </div>
    </div>
    <div>
      <h4>Entradas</h4>
      <div class="stack">
        ${linked.incoming.length ? linked.incoming.map(art => renderCompactArt(art, 'Entrada', art.sourceObjectId)).join('') : '<p class="muted">Sem entradas.</p>'}
      </div>
    </div>
  `;
}

function renderArticulationFilters() {
  const active = state.activeTypeFilters;
  const renderChip = key => {
    const isActive = active.has(key);
    const color = typeColor(key);
    return `<button type="button" class="chip ${isActive ? 'is-active' : 'is-inactive'}" aria-pressed="${isActive ? 'true' : 'false'}" data-type-filter="${escapeAttr(key)}" data-type="${escapeAttr(key)}" style="border-color:${escapeAttr(color)};${isActive ? `background:${escapeAttr(color)};color:#fff;` : `background:#fff;color:${escapeAttr(color)};`}">
      ${escapeHtml(typeLabel(key))}
    </button>`;
  };
  const allActive = active.size === state.articulationTypeKeys.length;
  els.articulationTypeFilters.innerHTML = `
    <button type="button" class="chip ${allActive ? 'is-active' : 'is-inactive'}" aria-pressed="${allActive ? 'true' : 'false'}" data-type-filter="all">Todos</button>
    ${state.articulationTypeKeys.map(renderChip).join('')}
  `;
  els.graphTypeFilters.innerHTML = `
    <button type="button" class="chip ${allActive ? 'is-active' : 'is-inactive'}" aria-pressed="${allActive ? 'true' : 'false'}" data-type-filter="all">Todos</button>
    ${state.articulationTypeKeys.map(renderChip).join('')}
  `;
}

function filteredArticulations() {
  const query = state.articulationSearch.trim().toLowerCase();
  return state.articulations.filter(art => {
    if (!state.activeTypeFilters.has(art.typeKey)) return false;
    if (!query) return true;
    const haystack = [
      art.articulationId,
      art.typeLabel,
      art.curatorialRationale,
      art.provenanceNote,
      art.sourceObjectTitle,
      art.targetObjectTitle,
      art.sourceObjectId,
      art.targetObjectId
    ].join(' ').toLowerCase();
    return haystack.includes(query);
  });
}

function renderArticulationList() {
  const items = filteredArticulations();
  els.articulationList.innerHTML = items.length ? items.map(art => `
    <button type="button" class="articulation-item ${art.articulationId === state.currentArticulationId ? 'is-active' : ''}" data-articulation-id="${escapeAttr(art.articulationId)}">
      <div class="articulation-item__meta">${escapeHtml(art.articulationId)} · ${escapeHtml(art.typeLabel)}</div>
      <div class="articulation-item__title">${escapeHtml(art.sourceObjectTitle || art.sourceObjectId)} → ${escapeHtml(art.targetObjectTitle || art.targetObjectId)}</div>
    </button>
  `).join('') : '<p class="muted">Nenhuma articulação corresponde ao filtro.</p>';
}

function renderSemanticExample() {
  const example = state.articulations.filter(art => art.sourceObjectId === 'ocd-ww1-propaganda_3387' && art.targetObjectId === 'ocd-ww1-propaganda_2524');
  els.semanticExample.innerHTML = example.map(art => `
    <button type="button" class="articulation-item ${art.articulationId === state.currentArticulationId ? 'is-active' : ''}" data-articulation-id="${escapeAttr(art.articulationId)}">
      <div class="articulation-item__meta">${escapeHtml(art.articulationId)} · ${escapeHtml(art.typeLabel)}</div>
      <div class="articulation-item__title">${escapeHtml(art.sourceObjectTitle)} → ${escapeHtml(art.targetObjectTitle)}</div>
      <div class="small-meta">${escapeHtml(art.provenanceNote || 'Proveniência não informada')}</div>
    </button>
  `).join('');
}

function renderArticulationDetail() {
  const art = articulationById(state.currentArticulationId);
  if (!art) {
    els.articulationDetail.innerHTML = '<p>Selecione uma articulação para ver seus detalhes.</p>';
    return;
  }
  const source = objectById(art.sourceObjectId);
  const target = objectById(art.targetObjectId);
  els.articulationDetail.innerHTML = `
    <div class="prose articulation-detail-box">
      <div class="tag-row">
        <span class="pill">${escapeHtml(art.articulationId)}</span>
        <span class="pill">${escapeHtml(art.typeLabel)}</span>
        <span class="pill">${escapeHtml(art.created)}</span>
      </div>
      <h2>${escapeHtml(source?.title || art.sourceObjectId)} → ${escapeHtml(target?.title || art.targetObjectId)}</h2>
      <div class="graph-actions">
        <button type="button" class="button button--secondary" data-action="graph-focus-articulation" data-articulation-id="${escapeAttr(art.articulationId)}">Ver no grafo</button>
        <button type="button" class="button button--secondary" data-action="go-object" data-object-id="${escapeAttr(art.sourceObjectId)}">Ir ao objeto de origem</button>
        <button type="button" class="button button--secondary" data-action="go-object" data-object-id="${escapeAttr(art.targetObjectId)}">Ir ao objeto de destino</button>
      </div>
      <h3>Justificativa curatorial</h3>
      ${paragraphsHtml(art.curatorialRationale)}
      <h3>Proveniência</h3>
      <p>${escapeHtml(art.provenanceNote || 'Não informado.')}</p>
      <h3>Origem e destino</h3>
      <ul>
        <li><strong>sourceObject:</strong> ${escapeHtml(art.sourceObjectId)} (${escapeHtml(source?.title || '')})</li>
        <li><strong>targetObject:</strong> ${escapeHtml(art.targetObjectId)} (${escapeHtml(target?.title || '')})</li>
        <li><strong>occursInNarrative:</strong> ${escapeHtml(art.narrativeId)}</li>
        <li><strong>hasArticulationType:</strong> ${escapeHtml(art.articulationType)}</li>
      </ul>
      <h3>Identificadores derivados</h3>
      ${formatInternalList(art.derivedFromUris, item => `<li><code>${escapeHtml(item)}</code></li>`)}
    </div>
  `;
}

function renderObjectSelection() {
  els.graphObjectSelection.innerHTML = state.objects.map(obj => `
    <label class="object-item" style="display:flex;gap:.65rem;align-items:flex-start">
      <input type="checkbox" data-object-select="${escapeAttr(obj.objectId)}" ${state.graphSelectedIds.has(obj.objectId) ? 'checked' : ''}>
      <span>
        <span class="object-item__meta">${escapeHtml(obj.order)} · ${escapeHtml(obj.date)}</span>
        <span class="object-item__title" style="display:block">${escapeHtml(obj.title)}</span>
      </span>
    </label>
  `).join('');
}

function renderGraphLegend() {
  els.graphLegend.innerHTML = state.articulationTypeKeys.map(key => `
    <div class="legend__item">
      <span class="legend__swatch" style="background:${typeColor(key)}"></span>
      <span>${escapeHtml(typeLabel(key))}</span>
    </div>
  `).join('');
}

function graphSelectionIds() {
  return new Set([...els.graphObjectSelection.querySelectorAll('input[type="checkbox"][data-object-select]')]
    .filter(input => input.checked)
    .map(input => input.getAttribute('data-object-select')));
}

function activeGraphTypes() {
  return new Set(state.activeTypeFilters);
}

function allGraphTypesActive() {
  return state.activeTypeFilters.size === state.articulationTypeKeys.length;
}

function buildGraphData() {
  const selectedIds = new Set(state.graphSelectedIds);
  const types = activeGraphTypes();
  const artsByType = state.articulations.filter(art => types.has(art.typeKey));
  const selectionCount = selectedIds.size;
  let includedArts = [];
  let includeObjects = new Set();
  let scope = 'full';

  if (selectionCount === 0) {
    includedArts = artsByType;
    scope = 'full';
    state.objects.forEach(obj => includeObjects.add(obj.objectId));
  } else if (selectionCount === 1) {
    const [selectedId] = [...selectedIds];
    includedArts = artsByType.filter(art => art.sourceObjectId === selectedId || art.targetObjectId === selectedId);
    scope = 'single';
    includeObjects.add(selectedId);
    includedArts.forEach(art => {
      includeObjects.add(art.sourceObjectId);
      includeObjects.add(art.targetObjectId);
    });
  } else {
    includedArts = artsByType.filter(art => selectedIds.has(art.sourceObjectId) && selectedIds.has(art.targetObjectId));
    scope = 'multi';
    selectedIds.forEach(id => includeObjects.add(id));
  }

  const graphSummary = {
    selectionCount,
    typeCount: state.activeTypeFilters.size,
    totalObjectCount: state.objects.length,
    totalArtCount: includedArts.length,
    objectCount: includeObjects.size,
    scope,
    allTypesActive: allGraphTypesActive(),
    message: includedArts.length === 0
      ? 'Nenhuma articulação corresponde aos critérios selecionados.'
      : ''
  };

  if (state.graphMode === 'simple') {
    const nodes = [...includeObjects].map(id => {
      const obj = objectById(id);
      return {
        data: {
          id,
          label: obj ? `${obj.order}. ${obj.title}` : id,
          kind: 'object',
          date: obj?.date || ''
        }
      };
    });
    const pairGroups = new Map();
    includedArts.forEach(art => {
      const key = [art.sourceObjectId, art.targetObjectId].sort().join('__');
      if (!pairGroups.has(key)) pairGroups.set(key, []);
      pairGroups.get(key).push(art);
    });
    const edges = [];
    pairGroups.forEach((items, key) => {
      items.sort((a, b) => a.articulationId.localeCompare(b.articulationId, 'en'));
      items.forEach((art, index) => {
        const offsetSequence = [30, -30, 56, -56, 82, -82, 108, -108];
        edges.push({
          data: {
            id: art.articulationId,
            source: art.sourceObjectId,
            target: art.targetObjectId,
            label: art.typeLabel,
            articulationId: art.articulationId,
            typeKey: art.typeKey,
            controlPointStepSize: offsetSequence[index] || (index % 2 === 0 ? 30 + (index * 12) : -(30 + (index * 12))),
            provenanceNote: art.provenanceNote
          }
        });
      });
    });
    return { nodes, edges, graphSummary };
  }

  const tntId = state.tnt.narrativeId;
  const nodes = [...includeObjects].map(id => {
    const obj = objectById(id);
    return {
      data: {
        id,
        label: obj ? `${obj.order}. ${obj.title}` : id,
        kind: 'object',
        date: obj?.date || ''
      }
    };
  });
  const narrativeNode = {
    data: {
      id: tntId,
      label: state.tnt.narrativeTitle,
      kind: 'narrative'
    }
  };
  const typeNodes = state.articulationTypeKeys
    .filter(key => types.has(key) && includedArts.some(art => art.typeKey === key))
    .map(key => ({
      data: {
        id: `type:${key}`,
        label: typeLabel(key),
        kind: 'type',
        typeKey: key
      }
    }));
  const articulationNodes = includedArts.map(art => ({
    data: {
      id: art.articulationId,
      label: art.articulationId,
      kind: 'articulation',
      typeKey: art.typeKey,
      typeLabel: art.typeLabel,
      sourceObjectId: art.sourceObjectId,
      targetObjectId: art.targetObjectId
    }
  }));

  const edges = [];
  includedArts.forEach(art => {
    edges.push({ data: { id: `${art.articulationId}__source`, source: art.articulationId, target: art.sourceObjectId, kind: 'sourceObject', label: 'sourceObject' } });
    edges.push({ data: { id: `${art.articulationId}__target`, source: art.articulationId, target: art.targetObjectId, kind: 'targetObject', label: 'targetObject' } });
    edges.push({ data: { id: `${art.articulationId}__narrative`, source: art.articulationId, target: tntId, kind: 'occursInNarrative', label: 'occursInNarrative' } });
    edges.push({ data: { id: `${art.articulationId}__type`, source: art.articulationId, target: `type:${art.typeKey}`, kind: 'hasArticulationType', label: 'hasArticulationType' } });
  });

  return { nodes: [...nodes, narrativeNode, ...typeNodes, ...articulationNodes], edges, graphSummary };
}

function graphStyle() {
  const typeStyles = state.articulationTypeKeys.map(key => ({
    selector: `edge[typeKey = "${key}"]`,
    style: {
      'line-color': typeColor(key),
      'target-arrow-color': typeColor(key),
      'source-arrow-color': typeColor(key),
      'opacity': 0.85
    }
  }));
  return [
    {
      selector: 'node',
      style: {
        'label': 'data(label)',
        'font-size': 11,
        'text-wrap': 'wrap',
        'text-max-width': 124,
        'color': '#23313a',
        'text-outline-width': 2.25,
        'text-outline-color': '#f9f6ef'
      }
    },
    {
      selector: 'node[kind = "object"]',
      style: {
        'shape': 'round-rectangle',
        'background-color': '#fff',
        'border-width': 2,
        'border-color': '#8e9ca6',
        'padding': '10px',
        'font-size': 11,
        'text-max-width': 135
      }
    },
    {
      selector: 'node[kind = "articulation"]',
      style: {
        'shape': 'diamond',
        'background-color': '#d7c4da',
        'border-width': 2,
        'border-color': '#8d6f94',
        'width': 26,
        'height': 26,
        'font-size': 10,
        'text-max-width': 116,
        'text-margin-y': -8
      }
    },
    {
      selector: 'node[kind = "narrative"]',
      style: {
        'shape': 'hexagon',
        'background-color': '#cfe0d0',
        'border-width': 2,
        'border-color': '#72906f',
        'width': 60,
        'height': 60,
        'font-size': 10,
        'text-max-width': 138
      }
    },
    {
      selector: 'node[kind = "type"]',
      style: {
        'shape': 'round-rectangle',
        'background-color': '#f0ede7',
        'border-width': 2,
        'border-color': '#9a8e7b',
        'padding': '8px',
        'font-size': 10,
        'text-max-width': 138
      }
    },
    {
      selector: 'node:selected',
      style: {
        'border-color': '#0d5cab',
        'border-width': 4,
        'background-color': '#fff7e8'
      }
    },
    {
      selector: 'edge',
      style: {
        'width': 2.2,
        'curve-style': 'bezier',
        'control-point-step-size': 'data(controlPointStepSize)',
        'target-arrow-shape': 'triangle',
        'arrow-scale': 1.0,
        'label': 'data(label)',
        'font-size': 8,
        'text-wrap': 'wrap',
        'text-max-width': 78,
        'text-margin-y': -6,
        'text-background-color': '#ffffff',
        'text-background-opacity': 0.75,
        'text-background-padding': 2,
        'text-rotation': 'autorotate',
        'line-color': '#88939b',
        'target-arrow-color': '#88939b',
        'opacity': 0.88
      }
    },
    ...typeStyles,
    {
      selector: 'edge[kind = "sourceObject"]',
      style: { 'line-style': 'solid', 'target-arrow-shape': 'triangle', 'width': 2.3, 'line-color': '#71838f', 'target-arrow-color': '#71838f' }
    },
    {
      selector: 'edge[kind = "targetObject"]',
      style: { 'line-style': 'solid', 'target-arrow-shape': 'triangle', 'width': 2.3, 'line-color': '#7d6f8f', 'target-arrow-color': '#7d6f8f' }
    },
    {
      selector: 'edge[kind = "occursInNarrative"]',
      style: { 'line-style': 'dashed', 'target-arrow-shape': 'triangle', 'width': 1.9, 'line-color': '#6f8d6f', 'target-arrow-color': '#6f8d6f' }
    },
    {
      selector: 'edge[kind = "hasArticulationType"]',
      style: { 'line-style': 'dotted', 'target-arrow-shape': 'triangle', 'width': 1.7, 'line-color': '#8b7f66', 'target-arrow-color': '#8b7f66' }
    },
    {
      selector: 'edge:selected',
      style: {
        'width': 4,
        'opacity': 1,
        'text-outline-width': 3
      }
    }
  ];
}

function renderGraphHint(summary = null) {
  const selectedCount = summary?.selectionCount ?? state.graphSelectedIds.size;
  const totalObjects = summary?.totalObjectCount ?? state.objects.length;
  const totalArts = summary?.totalArtCount ?? 0;
  const typeCount = summary?.typeCount ?? state.activeTypeFilters.size;
  const modeLabel = state.graphMode === 'simple' ? 'simplificada' : 'expandida';
  const scopeLabel = summary?.scope === 'single'
    ? 'um objeto selecionado'
    : summary?.scope === 'multi'
      ? 'múltiplos objetos selecionados'
      : 'nenhum objeto selecionado';
  els.graphHint.innerHTML = `
    <p><strong>Modo atual:</strong> ${escapeHtml(modeLabel)}.</p>
    <p><strong>Escopo:</strong> ${escapeHtml(scopeLabel)}.</p>
    <p><strong>Objetos exibidos:</strong> ${summary?.objectCount ?? (selectedCount === 0 ? totalObjects : selectedCount)} de ${totalObjects}.</p>
    <p><strong>Articulações exibidas:</strong> ${totalArts}.</p>
    <p><strong>Tipos ativos:</strong> ${typeCount} de ${state.articulationTypeKeys.length}.</p>
    <p>Na visão simplificada, os objetos culturais aparecem como nós e as articulações como arestas tipificadas. Na visão expandida, cada articulação passa a ser um nó próprio com conexões para origem, destino, narrativa e tipo.</p>
    ${totalArts === 0 ? '<p class="callout">Nenhuma articulação corresponde aos critérios selecionados.</p>' : ''}
  `;
}

function renderGraph() {
  const { nodes, edges, graphSummary } = buildGraphData();
  if (state.cy) {
    state.cy.destroy();
  }
  state.cy = cytoscape({
    container: els.graphCanvas,
    elements: [...nodes, ...edges],
    layout: {
      name: 'cose',
      animate: false,
      fit: true,
      padding: 72,
      nodeDimensionsIncludeLabels: true,
      randomize: false,
      nodeRepulsion: 18500,
      idealEdgeLength: 168,
      edgeElasticity: 0.18,
      gravity: 0.2,
      componentSpacing: 96,
      numIter: 720,
      initialTemp: 180,
      coolingFactor: 0.96,
      minTemp: 1.0
    },
    style: graphStyle(),
    wheelSensitivity: 0.25
  });
  state.cy.on('tap', 'node', evt => {
    const node = evt.target;
    const kind = node.data('kind');
    const id = node.id();
    if (kind === 'object') {
      setCurrentObject(id, false);
      selectGraphFocus([id]);
    } else if (kind === 'articulation') {
      setCurrentArticulation(id);
      selectGraphFocus([node.data('sourceObjectId'), node.data('targetObjectId')].filter(Boolean));
    } else if (kind === 'type') {
      const typeKey = node.data('typeKey');
      toggleTypeFilter(typeKey);
    }
  });
  state.cy.on('tap', 'edge', evt => {
    const edge = evt.target;
    const articulationId = edge.id();
    if (articulationById(articulationId)) {
      setCurrentArticulation(articulationId);
    }
  });
  state.cy.on('layoutstop', () => {
    state.cy.fit(undefined, 50);
  });
  renderGraphHint({
    ...graphSummary,
    objectCount: graphSummary.objectCount
  });
}

function selectGraphFocus(ids) {
  state.graphSelectedIds = new Set(ids && ids.length ? ids : []);
  syncGraphSelectionCheckboxes();
  renderGraph();
}

function syncGraphSelectionCheckboxes() {
  const checked = state.graphSelectedIds;
  [...els.graphObjectSelection.querySelectorAll('input[data-object-select]')].forEach(input => {
    input.checked = checked.has(input.getAttribute('data-object-select'));
  });
}

function setCurrentObject(objectId, renderGraphFragment = true) {
  if (!objectById(objectId)) return;
  state.currentObjectId = objectId;
  state.currentArticulationId = null;
  renderObjectNav();
  renderObjectDetail();
  renderObjectLinks();
  renderArticulationDetail();
  renderArticulationList();
  renderSemanticExample();
  if (renderGraphFragment) {
    state.graphSelectedIds = new Set([objectId]);
    syncGraphSelectionCheckboxes();
    renderGraph();
  }
  renderGraphHint();
}

function setCurrentArticulation(articulationId) {
  if (!articulationById(articulationId)) return;
  state.currentArticulationId = articulationId;
  const art = articulationById(articulationId);
  state.currentObjectId = art.sourceObjectId;
  renderObjectNav();
  renderObjectDetail();
  renderObjectLinks();
  renderArticulationDetail();
  renderArticulationList();
  renderSemanticExample();
  selectGraphFocus([art.sourceObjectId, art.targetObjectId]);
}

function selectNextObject(step) {
  const index = state.objects.findIndex(obj => obj.objectId === state.currentObjectId);
  if (index < 0) return;
  const next = state.objects[index + step];
  if (next) setCurrentObject(next.objectId);
}

function toggleTypeFilter(typeKey) {
  if (typeKey === 'all') {
    state.activeTypeFilters = new Set(state.articulationTypeKeys);
    state.typeFilterAllMode = true;
  } else if (state.typeFilterAllMode) {
    state.activeTypeFilters = new Set([typeKey]);
    state.typeFilterAllMode = false;
  } else if (state.activeTypeFilters.size === state.articulationTypeKeys.length) {
    state.activeTypeFilters = new Set([typeKey]);
  } else if (state.activeTypeFilters.has(typeKey)) {
    state.activeTypeFilters.delete(typeKey);
  } else {
    state.activeTypeFilters.add(typeKey);
  }
  state.typeFilterAllMode = state.activeTypeFilters.size === state.articulationTypeKeys.length;
  renderArticulationFilters();
  renderArticulationList();
  renderSemanticExample();
  syncGraphSelectionCheckboxes();
  renderGraph();
}

function updateGraphSelectionFromCheckBoxes() {
  state.graphSelectedIds = graphSelectionIds();
  renderGraph();
}

function resetGraphSelection() {
  state.graphSelectedIds = new Set();
  state.activeTypeFilters = new Set(state.articulationTypeKeys);
  state.typeFilterAllMode = true;
  syncGraphSelectionCheckboxes();
  renderArticulationFilters();
  renderArticulationList();
  renderSemanticExample();
  renderGraph();
}

function loadDataAndPrepare() {
  return Promise.all([
    fetch(DATA_FILES.tnt).then(r => r.text()),
    fetch(DATA_FILES.articulations).then(r => r.text()),
    fetch(DATA_FILES.cinema).then(r => r.text()),
    fetch(DATA_FILES.readme).then(r => r.text())
  ]).then(([tntText, artText, cinemaText, readmeText]) => {
    const tntRows = csvToObjects(tntText);
    const tnt = normalizeTnt(tntRows[0]);
    const articulationRows = csvToObjects(artText).map(normalizeArticulation);
    const cinema = parseCinemaMarkdown(cinemaText);
    const objects = tnt.connectedObjectIds.map((id, index) => {
      const section = cinema.objectsById.get(id);
      if (!section) {
        return null;
      }
      const europeanaUrl = section.sourceGroups.find(group => group.title.includes('Europeana'))?.items[0]?.url || '';
      const digitalUrl = section.sourceGroups.find(group => group.title.includes('Realização digital observada'))?.items[0]?.url || '';
      return {
        ...section,
        order: index + 1,
        europeanaUrl,
        digitalUrl
      };
    }).filter(Boolean);

    const objectMap = new Map(objects.map(obj => [obj.objectId, obj]));
    articulationRows.forEach(art => {
      const source = objectMap.get(art.sourceObjectId);
      const target = objectMap.get(art.targetObjectId);
      art.sourceObjectTitle = source?.title || art.sourceObjectId;
      art.targetObjectTitle = target?.title || art.targetObjectId;
    });

    const articulationMap = new Map(articulationRows.map(art => [art.articulationId, art]));
    const bySource = new Map();
    const byTarget = new Map();
    articulationRows.forEach(art => {
      if (!bySource.has(art.sourceObjectId)) bySource.set(art.sourceObjectId, []);
      if (!byTarget.has(art.targetObjectId)) byTarget.set(art.targetObjectId, []);
      bySource.get(art.sourceObjectId).push(art);
      byTarget.get(art.targetObjectId).push(art);
    });
    bySource.forEach(list => list.sort((a, b) => a.articulationId.localeCompare(b.articulationId, 'en')));
    byTarget.forEach(list => list.sort((a, b) => a.articulationId.localeCompare(b.articulationId, 'en')));

    return {
      tnt,
      objects,
      objectMap,
      articulations: articulationRows,
      articulationMap,
      articulationsBySource: bySource,
      articulationsByTarget: byTarget,
      readmeText
    };
  });
}

function bindEvents() {
  els.objectNav.addEventListener('click', evt => {
    const button = evt.target.closest('[data-object-id]');
    if (!button) return;
    setCurrentObject(button.getAttribute('data-object-id'));
    document.querySelector('#objetos').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  els.objectLinks.addEventListener('click', evt => {
    const button = evt.target.closest('[data-articulation-id]');
    if (!button) return;
    setCurrentArticulation(button.getAttribute('data-articulation-id'));
    document.querySelector('#articulacoes').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  els.objectDetail.addEventListener('click', evt => {
    const action = evt.target.closest('[data-action]');
    if (!action) return;
    const type = action.getAttribute('data-action');
    const objectId = action.getAttribute('data-object-id');
    const articulationId = action.getAttribute('data-articulation-id');
    if (type === 'object-prev') {
      selectNextObject(-1);
    } else if (type === 'object-next') {
      selectNextObject(1);
    } else if (type === 'graph-focus-object' && objectId) {
      selectGraphFocus([objectId]);
      document.querySelector('#grafo').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  els.articulationList.addEventListener('click', evt => {
    const button = evt.target.closest('[data-articulation-id]');
    if (!button) return;
    setCurrentArticulation(button.getAttribute('data-articulation-id'));
    document.querySelector('#articulacoes').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  els.semanticExample.addEventListener('click', evt => {
    const button = evt.target.closest('[data-articulation-id]');
    if (!button) return;
    setCurrentArticulation(button.getAttribute('data-articulation-id'));
  });

  els.articulationDetail.addEventListener('click', evt => {
    const action = evt.target.closest('[data-action]');
    if (!action) return;
    const type = action.getAttribute('data-action');
    const objectId = action.getAttribute('data-object-id');
    const articulationId = action.getAttribute('data-articulation-id');
    if (type === 'go-object' && objectId) {
      setCurrentObject(objectId);
      document.querySelector('#objetos').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (type === 'graph-focus-articulation' && articulationId) {
      const art = articulationById(articulationId);
      if (art) {
        selectGraphFocus([art.sourceObjectId, art.targetObjectId]);
        document.querySelector('#grafo').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  });

  els.articulationSearch.addEventListener('input', evt => {
    state.articulationSearch = evt.target.value || '';
    renderArticulationList();
  });

  els.articulationTypeFilters.addEventListener('click', evt => {
    const button = evt.target.closest('[data-type-filter]');
    if (!button) return;
    toggleTypeFilter(button.getAttribute('data-type-filter'));
  });

  els.graphTypeFilters.addEventListener('click', evt => {
    const button = evt.target.closest('[data-type-filter]');
    if (!button) return;
    toggleTypeFilter(button.getAttribute('data-type-filter'));
  });

  els.graphObjectSelection.addEventListener('change', evt => {
    if (evt.target.matches('input[type="checkbox"][data-object-select]')) {
      updateGraphSelectionFromCheckBoxes();
    }
  });

  els.modeSimple.addEventListener('click', () => {
    state.graphMode = 'simple';
    els.modeSimple.classList.add('is-active');
    els.modeExpanded.classList.remove('is-active');
    renderGraph();
  });

  els.modeExpanded.addEventListener('click', () => {
    state.graphMode = 'expanded';
    els.modeExpanded.classList.add('is-active');
    els.modeSimple.classList.remove('is-active');
    renderGraph();
  });

  els.graphReset.addEventListener('click', () => {
    resetGraphSelection();
  });
}

function populateStaticRefs() {
  els.tntOverview = document.getElementById('tnt-overview');
  els.objectNav = document.getElementById('object-nav');
  els.objectLinks = document.getElementById('object-links');
  els.objectDetail = document.getElementById('object-detail');
  els.articulationSearch = document.getElementById('articulation-search');
  els.articulationTypeFilters = document.getElementById('articulation-type-filters');
  els.articulationList = document.getElementById('articulation-list');
  els.semanticExample = document.getElementById('semantic-example');
  els.articulationDetail = document.getElementById('articulation-detail');
  els.modeSimple = document.getElementById('mode-simple');
  els.modeExpanded = document.getElementById('mode-expanded');
  els.graphReset = document.getElementById('graph-reset');
  els.graphObjectSelection = document.getElementById('graph-object-selection');
  els.graphTypeFilters = document.getElementById('graph-type-filters');
  els.graphLegend = document.getElementById('graph-legend');
  els.graphHint = document.getElementById('graph-hint');
  els.graphCanvas = document.getElementById('graph-canvas');
  els.loadStatus = document.getElementById('load-status');
}

async function boot() {
  populateStaticRefs();
  bindEvents();
  try {
    setStatus('Carregando dados locais e preparando a exposição...');
    const data = await loadDataAndPrepare();
    state.tnt = data.tnt;
    state.objects = data.objects;
    state.objectMap = data.objectMap;
    state.articulations = data.articulations;
    state.articulationMap = data.articulationMap;
    state.articulationsBySource = data.articulationsBySource;
    state.articulationsByTarget = data.articulationsByTarget;
    state.readmeText = data.readmeText;
    state.currentObjectId = state.objects[0]?.objectId || null;
    state.currentArticulationId = state.articulations[0]?.articulationId || null;
    state.typeFilterAllMode = true;
    state.graphSelectedIds = new Set();
    renderOverview();
    renderObjectNav();
    renderObjectLinks();
    renderArticulationFilters();
    renderObjectSelection();
    renderGraphLegend();
    renderObjectDetail();
    renderArticulationList();
    renderSemanticExample();
    renderArticulationDetail();
    renderGraph();
    setStatus(`Dados carregados: ${state.objects.length} objetos e ${state.articulations.length} articulações.`);
    state.loaded = true;
  } catch (error) {
    console.error(error);
    setStatus(`Falha ao carregar a aplicação: ${error.message}`, true);
    els.tntOverview.innerHTML = `<p class="callout">Não foi possível carregar os dados locais. Execute a aplicação por meio de um servidor HTTP local na pasta do projeto.</p>`;
  }
}

document.addEventListener('DOMContentLoaded', boot);
