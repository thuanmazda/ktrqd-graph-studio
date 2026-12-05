import { computeGraphStats } from './parsers';
import { formatWeight } from './utils';
import type {
  AlgorithmRunOutput,
  BellmanFordResult,
  DijkstraResult,
  DijkstraStepRow,
  FloydWarshallResult,
  GraphData,
  KShortestPathsResult,
  MaxFlowResult,
  MstResult,
} from './types';

export type ReportLanguage = 'vi' | 'en';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getAlgorithmDisplayName(result: AlgorithmRunOutput, lang: ReportLanguage): string {
  switch (result.algorithm) {
    case 'dijkstra':
      return lang === 'vi' ? 'Thuật toán Dijkstra (Đường đi ngắn nhất)' : "Dijkstra's Shortest Path";
    case 'max-flow':
      return lang === 'vi' ? 'Luồng cực đại Edmonds-Karp & Lát cắt cực tiểu' : 'Edmonds-Karp Max Flow & Min-Cut';
    case 'bellman-ford':
      return lang === 'vi' ? 'Thuật toán Bellman-Ford (Hỗ trợ trọng số âm)' : 'Bellman-Ford Shortest Path';
    case 'floyd-warshall':
      return lang === 'vi' ? 'Thuật toán Floyd-Warshall (Mọi cặp đỉnh)' : 'Floyd-Warshall All-Pairs Shortest Paths';
    case 'k-shortest-paths':
      return lang === 'vi' ? 'Yen K-Đường đi ngắn nhất' : "Yen's K-Shortest Loopless Paths";
    case 'kruskal':
      return lang === 'vi' ? 'Cây khung nhỏ nhất Kruskal' : "Kruskal's Minimum Spanning Tree";
    case 'prim':
      return lang === 'vi' ? 'Cây khung nhỏ nhất Prim' : "Prim's Minimum Spanning Tree";
  }
}

function getHighlightedEdgeSet(result: AlgorithmRunOutput | null): Set<string> {
  if (!result) return new Set();
  switch (result.algorithm) {
    case 'dijkstra':
    case 'bellman-ford':
      return new Set(result.pathEdgeIds);
    case 'max-flow':
      return new Set(
        Object.entries(result.edgeFlows)
          .filter(([, f]) => f > 0)
          .map(([id]) => id),
      );
    case 'k-shortest-paths':
      return new Set(result.paths[0]?.edgeIds ?? []);
    case 'kruskal':
    case 'prim':
      return new Set(result.selectedEdgeIds);
    case 'floyd-warshall':
      return new Set();
  }
}

export function renderGraphSvgSnapshot(
  graph: GraphData,
  result: AlgorithmRunOutput | null,
): string {
  if (graph.nodes.length === 0) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 200" width="600" height="200"></svg>';
  }

  const padding = 64;
  const xs = graph.nodes.map((n) => n.x);
  const ys = graph.nodes.map((n) => n.y);
  const minX = Math.min(...xs) - padding;
  const minY = Math.min(...ys) - padding;
  const maxX = Math.max(...xs) + padding;
  const maxY = Math.max(...ys) + padding;
  const width = Math.max(360, maxX - minX);
  const height = Math.max(240, maxY - minY);

  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const highlighted = getHighlightedEdgeSet(result);
  const minCutSet =
    result?.algorithm === 'max-flow' ? new Set(result.minCut.cutEdgeIds) : new Set<string>();

  const edgePairCounts = new Map<string, number>();
  for (const e of graph.edges) {
    const key = [e.source, e.target].sort().join('|');
    edgePairCounts.set(key, (edgePairCounts.get(key) ?? 0) + 1);
  }

  const edgeSvg = graph.edges
    .map((edge) => {
      const u = nodeMap.get(edge.source);
      const v = nodeMap.get(edge.target);
      if (!u || !v) return '';

      const key = [edge.source, edge.target].sort().join('|');
      const hasOpposite = (edgePairCounts.get(key) ?? 0) > 1;
      const isHighlight = highlighted.has(edge.id);
      const isCut = minCutSet.has(edge.id);

      const stroke = edge.disabled
        ? '#cbd5e1'
        : isCut
          ? '#ef4444'
          : isHighlight
            ? '#2563eb'
            : '#64748b';
      const strokeWidth = isHighlight || isCut ? 3 : 1.75;
      const dash = edge.disabled ? ' stroke-dasharray="5 4"' : isCut ? ' stroke-dasharray="6 3"' : '';
      const marker = graph.directed
        ? isCut
          ? ' marker-end="url(#arrow-cut)"'
          : isHighlight
            ? ' marker-end="url(#arrow-hi)"'
            : ' marker-end="url(#arrow)"'
        : '';

      const dx = v.x - u.x;
      const dy = v.y - u.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const ux = dx / len;
      const uy = dy / len;
      const r = 22;

      const x1 = u.x + ux * r;
      const y1 = u.y + uy * r;
      const x2 = v.x - ux * (r + (graph.directed ? 5 : 0));
      const y2 = v.y - uy * (r + (graph.directed ? 5 : 0));

      const mx = (u.x + v.x) / 2;
      const my = (u.y + v.y) / 2;
      const offset = hasOpposite ? 24 : 0;
      const cx = mx - uy * offset;
      const cy = my + ux * offset;

      const labelX = hasOpposite ? (mx + cx) / 2 : mx - uy * 12;
      const labelY = hasOpposite ? (my + cy) / 2 : my + ux * 12;

      let labelText = formatWeight(edge.weight);
      if (result?.algorithm === 'max-flow') {
        const flow = result.edgeFlows[edge.id] ?? 0;
        const cap = result.edgeCapacities[edge.id] ?? edge.capacity ?? edge.weight;
        labelText = `${formatWeight(flow)}/${formatWeight(cap)}`;
      }

      const pathD = hasOpposite
        ? `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`
        : `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;

      return `<g>
        <path d="${pathD}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}"${dash}${marker} />
        <rect x="${(labelX - 18).toFixed(1)}" y="${(labelY - 10).toFixed(1)}" width="36" height="18" rx="4" fill="#ffffff" stroke="#e2e8f0" />
        <text x="${labelX.toFixed(1)}" y="${(labelY + 3).toFixed(1)}" text-anchor="middle" font-size="11" font-family="ui-monospace, monospace" fill="${isCut ? '#dc2626' : isHighlight ? '#1d4ed8' : '#334155'}">${escapeHtml(labelText)}</text>
      </g>`;
    })
    .join('\n');

  const nodeSvg = graph.nodes
    .map((node) => {
      const isSource = node.id === graph.sourceId;
      const isSink = node.id === graph.sinkId;
      const fill = node.disabled
        ? '#f1f5f9'
        : isSource
          ? '#dcfce7'
          : isSink
            ? '#fee2e2'
            : '#ffffff';
      const stroke = node.disabled
        ? '#94a3b8'
        : isSource
          ? '#16a34a'
          : isSink
            ? '#dc2626'
            : '#334155';
      return `<g>
        <circle cx="${node.x}" cy="${node.y}" r="21" fill="${fill}" stroke="${stroke}" stroke-width="2.2" />
        <text x="${node.x}" y="${node.y + 4}" text-anchor="middle" font-size="13" font-weight="600" font-family="system-ui, sans-serif" fill="#0f172a">${escapeHtml(node.label)}</text>
      </g>`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" style="max-width:100%;height:auto;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
    <defs>
      <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
      </marker>
      <marker id="arrow-hi" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563eb" />
      </marker>
      <marker id="arrow-cut" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#ef4444" />
      </marker>
    </defs>
    ${edgeSvg}
    ${nodeSvg}
  </svg>`;
}

function formatKtrqdCell(
  row: DijkstraStepRow,
  nodeId: string,
  nodeLabels: Map<string, string>,
): string {
  const d = row.distances[nodeId];
  const pred = row.predecessors[nodeId];
  const dStr = d === undefined || !Number.isFinite(d) ? '∞' : formatWeight(d);
  const pStr = pred ? (nodeLabels.get(pred) ?? pred) : '–';
  const settledMark = row.settledIds.includes(nodeId) ? '*' : '';
  return `(${dStr}, ${pStr})${settledMark}`;
}

export function generateMarkdownReport(
  graph: GraphData,
  result: AlgorithmRunOutput | null,
  lang: ReportLanguage = 'vi',
): string {
  const stats = computeGraphStats(graph);
  const nodeLabels = new Map(graph.nodes.map((n) => [n.id, n.label]));
  const lines: string[] = [];

  lines.push(
    lang === 'vi'
      ? `# Báo cáo Phân tích Đồ thị — ${graph.name ?? 'KTRQĐ Graph Studio'}`
      : `# Graph Analysis Report — ${graph.name ?? 'KTRQD Graph Studio'}`,
  );
  lines.push('');
  lines.push(
    lang === 'vi'
      ? `- **Loại đồ thị:** ${graph.directed ? 'Có hướng' : 'Vô hướng'} | **Số đỉnh:** ${stats.activeNodeCount}/${stats.nodeCount} | **Số cạnh:** ${stats.activeEdgeCount}/${stats.edgeCount}`
      : `- **Type:** ${graph.directed ? 'Directed' : 'Undirected'} | **Vertices:** ${stats.activeNodeCount}/${stats.nodeCount} | **Edges:** ${stats.activeEdgeCount}/${stats.edgeCount}`,
  );
  if (graph.sourceId || graph.sinkId) {
    lines.push(
      lang === 'vi'
        ? `- **Đỉnh đầu (s):** ${graph.sourceId ?? '–'} | **Đỉnh cuối (z):** ${graph.sinkId ?? '–'}`
        : `- **Source (s):** ${graph.sourceId ?? '–'} | **Sink (z):** ${graph.sinkId ?? '–'}`,
    );
  }
  lines.push('');

  lines.push(lang === 'vi' ? '## 1. Danh sách cạnh' : '## 1. Edge List');
  lines.push(
    lang === 'vi'
      ? '| Đỉnh đầu | Đỉnh cuối | Trọng số | Dung lượng | Trạng thái |'
      : '| Source | Target | Weight | Capacity | Status |',
  );
  lines.push('| --- | --- | ---: | ---: | --- |');
  for (const e of graph.edges) {
    const src = nodeLabels.get(e.source) ?? e.source;
    const dst = nodeLabels.get(e.target) ?? e.target;
    const cap = e.capacity ?? e.weight;
    const status = e.disabled
      ? lang === 'vi'
        ? 'Vô hiệu (What-If)'
        : 'Disabled (What-If)'
      : lang === 'vi'
        ? 'Hoạt động'
        : 'Active';
    lines.push(`| ${src} | ${dst} | ${formatWeight(e.weight)} | ${formatWeight(cap)} | ${status} |`);
  }
  lines.push('');

  if (!result) {
    return lines.join('\n');
  }

  lines.push(
    lang === 'vi'
      ? `## 2. Kết quả: ${getAlgorithmDisplayName(result, lang)}`
      : `## 2. Result: ${getAlgorithmDisplayName(result, lang)}`,
  );
  lines.push('');

  if (result.algorithm === 'dijkstra' || result.algorithm === 'bellman-ford') {
    lines.push(...renderShortestPathMarkdown(result, graph, nodeLabels, lang));
  } else if (result.algorithm === 'max-flow') {
    lines.push(...renderMaxFlowMarkdown(result, graph, nodeLabels, lang));
  } else if (result.algorithm === 'floyd-warshall') {
    lines.push(...renderFloydMarkdown(result, lang));
  } else if (result.algorithm === 'k-shortest-paths') {
    lines.push(...renderKspMarkdown(result, nodeLabels, lang));
  } else {
    lines.push(...renderMstMarkdown(result, graph, nodeLabels, lang));
  }

  return lines.join('\n');
}

function renderShortestPathMarkdown(
  result: DijkstraResult | BellmanFordResult,
  graph: GraphData,
  nodeLabels: Map<string, string>,
  lang: ReportLanguage,
): string[] {
  const lines: string[] = [];
  if (result.warningVi || result.warningEn) {
    lines.push(`> **${lang === 'vi' ? 'Cảnh báo' : 'Warning'}:** ${lang === 'vi' ? result.warningVi : result.warningEn}`);
    lines.push('');
  }
  if (result.reachable) {
    const pathStr = result.pathNodeIds.map((id) => nodeLabels.get(id) ?? id).join(' → ');
    lines.push(
      lang === 'vi'
        ? `**Đường đi tối ưu:** \`${pathStr}\` — **Tổng chi phí = ${formatWeight(result.totalCost)}**`
        : `**Optimal Path:** \`${pathStr}\` — **Total Cost = ${formatWeight(result.totalCost)}**`,
    );
  } else {
    lines.push(
      lang === 'vi'
        ? '**Kết luận:** Không tìm thấy đường đi hợp lệ tới đỉnh đích.'
        : '**Summary:** No valid path found to sink.',
    );
  }
  lines.push('');

  const activeNodes = graph.nodes.filter((n) => !n.disabled);
  if (result.rows.length > 0 && activeNodes.length > 0) {
    lines.push(lang === 'vi' ? '### Bảng từng bước (KTRQĐ)' : '### Step-by-Step Iteration Table');
    const header = [
      lang === 'vi' ? 'Bước' : 'Step',
      lang === 'vi' ? 'Đỉnh chọn' : 'Selected',
      ...activeNodes.map((n) => n.label),
      lang === 'vi' ? 'Diễn giải' : 'Notes',
    ];
    lines.push(`| ${header.join(' | ')} |`);
    lines.push(`| ${header.map(() => '---').join(' | ')} |`);
    for (const row of result.rows) {
      const sel = row.selectedNodeId ? (nodeLabels.get(row.selectedNodeId) ?? row.selectedNodeId) : '–';
      const cells = activeNodes.map((n) => formatKtrqdCell(row, n.id, nodeLabels));
      const note = lang === 'vi' ? row.explanationVi : row.explanationEn;
      lines.push(`| ${row.step} | ${sel} | ${cells.join(' | ')} | ${note} |`);
    }
    lines.push('');
  }
  return lines;
}

function renderMaxFlowMarkdown(
  result: MaxFlowResult,
  graph: GraphData,
  nodeLabels: Map<string, string>,
  lang: ReportLanguage,
): string[] {
  const lines: string[] = [];
  lines.push(
    lang === 'vi'
      ? `**Luồng cực đại (${result.sourceId} → ${result.sinkId}):** \`${formatWeight(result.maxFlow)}\` | **Lát cắt cực tiểu:** \`${formatWeight(result.minCut.cutCapacity)}\``
      : `**Max Flow (${result.sourceId} → ${result.sinkId}):** \`${formatWeight(result.maxFlow)}\` | **Min-Cut Capacity:** \`${formatWeight(result.minCut.cutCapacity)}\``,
  );
  lines.push('');
  lines.push(
    lang === 'vi'
      ? `- Tập S: {${result.minCut.setS.map((id) => nodeLabels.get(id) ?? id).join(', ')}}`
      : `- Set S: {${result.minCut.setS.map((id) => nodeLabels.get(id) ?? id).join(', ')}}`,
  );
  lines.push(
    lang === 'vi'
      ? `- Tập T: {${result.minCut.setT.map((id) => nodeLabels.get(id) ?? id).join(', ')}}`
      : `- Set T: {${result.minCut.setT.map((id) => nodeLabels.get(id) ?? id).join(', ')}}`,
  );
  lines.push('');

  if (result.augmentSteps.length > 0) {
    lines.push(lang === 'vi' ? '### Các đường tăng luồng (Edmonds-Karp)' : '### Augmenting Paths');
    lines.push(
      lang === 'vi'
        ? '| Bước | Đường tăng luồng | Δ (Nút cổ chai) | Luồng tích lũy |'
        : '| Step | Augmenting Path | Δ (Bottleneck) | Cumulative Flow |',
    );
    lines.push('| ---: | --- | ---: | ---: |');
    for (const s of result.augmentSteps) {
      const p = s.pathNodeIds.map((id) => nodeLabels.get(id) ?? id).join(' → ');
      lines.push(`| ${s.step} | ${p} | ${formatWeight(s.bottleneck)} | ${formatWeight(s.cumulativeFlow)} |`);
    }
    lines.push('');
  }

  lines.push(lang === 'vi' ? '### Phân bổ luồng trên cạnh' : '### Edge Flow Allocation');
  lines.push(
    lang === 'vi'
      ? '| Cạnh | Luồng / Dung lượng | Tỷ lệ | Thuộc Min-Cut |'
      : '| Edge | Flow / Capacity | Utilization | Min-Cut Edge |',
  );
  lines.push('| --- | ---: | ---: | --- |');
  const cutSet = new Set(result.minCut.cutEdgeIds);
  for (const e of graph.edges) {
    if (e.disabled) continue;
    const f = result.edgeFlows[e.id] ?? 0;
    const cap = result.edgeCapacities[e.id] ?? e.capacity ?? e.weight;
    const pct = cap > 0 ? `${Math.round((f / cap) * 100)}%` : '0%';
    const src = nodeLabels.get(e.source) ?? e.source;
    const dst = nodeLabels.get(e.target) ?? e.target;
    lines.push(
      `| ${src} → ${dst} | ${formatWeight(f)} / ${formatWeight(cap)} | ${pct} | ${cutSet.has(e.id) ? 'Yes' : 'No'} |`,
    );
  }
  lines.push('');
  return lines;
}

function renderFloydMarkdown(result: FloydWarshallResult, lang: ReportLanguage): string[] {
  const lines: string[] = [];
  if (result.hasNegativeCycle) {
    lines.push(`> **${lang === 'vi' ? 'Cảnh báo' : 'Warning'}:** ${lang === 'vi' ? result.warningVi : result.warningEn}`);
    lines.push('');
  }
  lines.push(lang === 'vi' ? '### Ma trận khoảng cách ngắn nhất' : '### All-Pairs Shortest Distance Matrix');
  const headers = [' ', ...result.nodeIds.map((id) => result.nodeLabels[id] ?? id)];
  lines.push(`| ${headers.join(' | ')} |`);
  lines.push(`| ${headers.map(() => '---').join(' | ')} |`);
  result.nodeIds.forEach((id, i) => {
    const rowVals = result.distMatrix[i].map((v) => formatWeight(v));
    lines.push(`| **${result.nodeLabels[id] ?? id}** | ${rowVals.join(' | ')} |`);
  });
  lines.push('');
  return lines;
}

function renderKspMarkdown(
  result: KShortestPathsResult,
  nodeLabels: Map<string, string>,
  lang: ReportLanguage,
): string[] {
  const lines: string[] = [];
  lines.push(
    lang === 'vi'
      ? '| Hạng | Đường đi | Tổng chi phí |'
      : '| Rank | Path | Total Cost |',
  );
  lines.push('| ---: | --- | ---: |');
  for (const p of result.paths) {
    const route = p.nodeIds.map((id) => nodeLabels.get(id) ?? id).join(' → ');
    lines.push(`| #${p.rank} | ${route} | ${formatWeight(p.totalCost)} |`);
  }
  lines.push('');
  return lines;
}

function renderMstMarkdown(
  result: MstResult,
  graph: GraphData,
  nodeLabels: Map<string, string>,
  lang: ReportLanguage,
): string[] {
  const lines: string[] = [];
  lines.push(
    lang === 'vi'
      ? `**Tổng trọng số cây khung:** \`${formatWeight(result.totalWeight)}\` (${result.selectedEdgeIds.length} cạnh)`
      : `**Total Spanning Weight:** \`${formatWeight(result.totalWeight)}\` (${result.selectedEdgeIds.length} edges)`,
  );
  lines.push('');
  const edgeMap = new Map(graph.edges.map((e) => [e.id, e]));
  lines.push(lang === 'vi' ? '| Cạnh MST | Trọng số |' : '| MST Edge | Weight |');
  lines.push('| --- | ---: |');
  for (const id of result.selectedEdgeIds) {
    const e = edgeMap.get(id);
    if (!e) continue;
    const src = nodeLabels.get(e.source) ?? e.source;
    const dst = nodeLabels.get(e.target) ?? e.target;
    lines.push(`| ${src} – ${dst} | ${formatWeight(e.weight)} |`);
  }
  lines.push('');
  return lines;
}

export function generateHtmlReport(
  graph: GraphData,
  result: AlgorithmRunOutput | null,
  lang: ReportLanguage = 'vi',
): string {
  const stats = computeGraphStats(graph);
  const nodeLabels = new Map(graph.nodes.map((n) => [n.id, n.label]));
  const title =
    lang === 'vi'
      ? `Báo cáo Phân tích Đồ thị — ${graph.name ?? 'KTRQĐ Graph Studio'}`
      : `Graph Analysis Report — ${graph.name ?? 'KTRQD Graph Studio'}`;
  const svg = renderGraphSvgSnapshot(graph, result);

  const edgeRows = graph.edges
    .map((e) => {
      const src = escapeHtml(nodeLabels.get(e.source) ?? e.source);
      const dst = escapeHtml(nodeLabels.get(e.target) ?? e.target);
      const cap = formatWeight(e.capacity ?? e.weight);
      const flowCell =
        result?.algorithm === 'max-flow'
          ? `<td>${formatWeight(result.edgeFlows[e.id] ?? 0)} / ${cap}</td>`
          : '';
      const status = e.disabled
        ? `<span class="badge muted">${lang === 'vi' ? 'Vô hiệu' : 'Disabled'}</span>`
        : `<span class="badge ok">${lang === 'vi' ? 'Hoạt động' : 'Active'}</span>`;
      return `<tr><td>${src} ${graph.directed ? '→' : '–'} ${dst}</td><td>${formatWeight(e.weight)}</td><td>${cap}</td>${flowCell}<td>${status}</td></tr>`;
    })
    .join('\n');

  let resultSectionHtml = '';
  if (result) {
    const algoTitle = escapeHtml(getAlgorithmDisplayName(result, lang));
    let summaryBox = '';
    let detailTable = '';

    if (result.algorithm === 'dijkstra' || result.algorithm === 'bellman-ford') {
      const pathText = result.reachable
        ? `${result.pathNodeIds.map((id) => escapeHtml(nodeLabels.get(id) ?? id)).join(' → ')} (${lang === 'vi' ? 'Tổng chi phí' : 'Total Cost'}: <strong>${formatWeight(result.totalCost)}</strong>)`
        : escapeHtml(lang === 'vi' ? 'Không tìm thấy đường đi hợp lệ.' : 'No valid path found.');
      summaryBox = `<div class="summary">${pathText}</div>`;
      const activeNodes = graph.nodes.filter((n) => !n.disabled);
      const thCols = activeNodes.map((n) => `<th>${escapeHtml(n.label)}</th>`).join('');
      const bodyRows = result.rows
        .map((row) => {
          const sel = row.selectedNodeId ? escapeHtml(nodeLabels.get(row.selectedNodeId) ?? row.selectedNodeId) : '–';
          const tds = activeNodes
            .map((n) => `<td><code>${escapeHtml(formatKtrqdCell(row, n.id, nodeLabels))}</code></td>`)
            .join('');
          const note = escapeHtml(lang === 'vi' ? row.explanationVi : row.explanationEn);
          return `<tr><td>${row.step}</td><td><strong>${sel}</strong></td>${tds}<td>${note}</td></tr>`;
        })
        .join('\n');
      detailTable = `<h3>${lang === 'vi' ? 'Bảng các bước KTRQĐ' : 'Step-by-Step Table'}</h3>
        <table><thead><tr><th>${lang === 'vi' ? 'Bước' : 'Step'}</th><th>${lang === 'vi' ? 'Đỉnh chọn' : 'Selected'}</th>${thCols}<th>${lang === 'vi' ? 'Diễn giải' : 'Explanation'}</th></tr></thead>
        <tbody>${bodyRows}</tbody></table>`;
    } else if (result.algorithm === 'max-flow') {
      const sText = result.minCut.setS.map((id) => escapeHtml(nodeLabels.get(id) ?? id)).join(', ');
      const tText = result.minCut.setT.map((id) => escapeHtml(nodeLabels.get(id) ?? id)).join(', ');
      summaryBox = `<div class="summary">
        <strong>${lang === 'vi' ? 'Luồng cực đại' : 'Max Flow'}:</strong> ${formatWeight(result.maxFlow)} &nbsp;|&nbsp;
        <strong>${lang === 'vi' ? 'Lát cắt cực tiểu' : 'Min-Cut'}:</strong> ${formatWeight(result.minCut.cutCapacity)}
        (S = {${sText}}, T = {${tText}})
      </div>`;
      const augRows = result.augmentSteps
        .map((s) => {
          const p = s.pathNodeIds.map((id) => escapeHtml(nodeLabels.get(id) ?? id)).join(' → ');
          return `<tr><td>${s.step}</td><td>${p}</td><td>${formatWeight(s.bottleneck)}</td><td>${formatWeight(s.cumulativeFlow)}</td></tr>`;
        })
        .join('\n');
      detailTable = `<h3>${lang === 'vi' ? 'Các bước tăng luồng (Edmonds-Karp)' : 'Augmenting Steps'}</h3>
        <table><thead><tr><th>${lang === 'vi' ? 'Bước' : 'Step'}</th><th>${lang === 'vi' ? 'Đường tăng luồng' : 'Path'}</th><th>Δ</th><th>${lang === 'vi' ? 'Tích lũy' : 'Cumulative'}</th></tr></thead>
        <tbody>${augRows}</tbody></table>`;
    } else if (result.algorithm === 'floyd-warshall') {
      const ths = result.nodeIds.map((id) => `<th>${escapeHtml(result.nodeLabels[id] ?? id)}</th>`).join('');
      const rowsHtml = result.nodeIds
        .map((id, i) => {
          const cells = result.distMatrix[i].map((v) => `<td>${escapeHtml(formatWeight(v))}</td>`).join('');
          return `<tr><th>${escapeHtml(result.nodeLabels[id] ?? id)}</th>${cells}</tr>`;
        })
        .join('\n');
      summaryBox = `<div class="summary">${result.hasNegativeCycle ? escapeHtml((lang === 'vi' ? result.warningVi : result.warningEn) ?? '') : escapeHtml(lang === 'vi' ? 'Ma trận khoảng cách ngắn nhất mọi cặp đỉnh.' : 'All-pairs shortest path distance matrix.')}</div>`;
      detailTable = `<table><thead><tr><th></th>${ths}</tr></thead><tbody>${rowsHtml}</tbody></table>`;
    } else if (result.algorithm === 'k-shortest-paths') {
      summaryBox = `<div class="summary">${lang === 'vi' ? 'Tìm được' : 'Found'} <strong>${result.paths.length}</strong> ${lang === 'vi' ? 'đường đi không lặp' : 'loopless paths'}.</div>`;
      const rowsHtml = result.paths
        .map(
          (p) =>
            `<tr><td>#${p.rank}</td><td>${p.nodeIds.map((id) => escapeHtml(nodeLabels.get(id) ?? id)).join(' → ')}</td><td><strong>${formatWeight(p.totalCost)}</strong></td></tr>`,
        )
        .join('\n');
      detailTable = `<table><thead><tr><th>#</th><th>${lang === 'vi' ? 'Đường đi' : 'Path'}</th><th>${lang === 'vi' ? 'Chi phí' : 'Cost'}</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
    } else {
      const edgeMap = new Map(graph.edges.map((e) => [e.id, e]));
      summaryBox = `<div class="summary">${lang === 'vi' ? 'Tổng trọng số cây khung nhỏ nhất' : 'MST Total Weight'}: <strong>${formatWeight(result.totalWeight)}</strong></div>`;
      const rowsHtml = result.selectedEdgeIds
        .map((id) => {
          const e = edgeMap.get(id);
          if (!e) return '';
          const src = escapeHtml(nodeLabels.get(e.source) ?? e.source);
          const dst = escapeHtml(nodeLabels.get(e.target) ?? e.target);
          return `<tr><td>${src} – ${dst}</td><td>${formatWeight(e.weight)}</td></tr>`;
        })
        .join('\n');
      detailTable = `<table><thead><tr><th>${lang === 'vi' ? 'Cạnh' : 'Edge'}</th><th>${lang === 'vi' ? 'Trọng số' : 'Weight'}</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
    }

    resultSectionHtml = `<section>
      <h2>${algoTitle}</h2>
      ${summaryBox}
      ${detailTable}
    </section>`;
  }

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0f172a; max-width: 980px; margin: 32px auto; padding: 0 20px; line-height: 1.5; }
    h1 { font-size: 1.6rem; margin-bottom: 6px; }
    h2 { font-size: 1.25rem; margin-top: 28px; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
    h3 { font-size: 1rem; margin-top: 18px; }
    .meta { color: #475569; font-size: 0.92rem; margin-bottom: 18px; }
    .summary { background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 12px 16px; margin: 12px 0; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 0.9rem; }
    th, td { border: 1px solid #e2e8f0; padding: 7px 10px; text-align: left; }
    th { background: #f8fafc; font-weight: 600; }
    code { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 0.85em; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 0.78rem; font-weight: 500; }
    .badge.ok { background: #dcfce7; color: #166534; }
    .badge.muted { background: #f1f5f9; color: #64748b; }
    @media print { body { margin: 12px; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="meta">
    ${lang === 'vi' ? 'Loại' : 'Type'}: <strong>${graph.directed ? (lang === 'vi' ? 'Có hướng' : 'Directed') : lang === 'vi' ? 'Vô hướng' : 'Undirected'}</strong> |
    ${lang === 'vi' ? 'Đỉnh' : 'Vertices'}: <strong>${stats.activeNodeCount}/${stats.nodeCount}</strong> |
    ${lang === 'vi' ? 'Cạnh' : 'Edges'}: <strong>${stats.activeEdgeCount}/${stats.edgeCount}</strong>
  </div>
  <section>
    <h2>${lang === 'vi' ? 'Sơ đồ mạng lưới' : 'Network Diagram'}</h2>
    ${svg}
  </section>
  ${resultSectionHtml}
  <section>
    <h2>${lang === 'vi' ? 'Bảng cạnh đồ thị' : 'Graph Edges'}</h2>
    <table>
      <thead><tr><th>${lang === 'vi' ? 'Cạnh' : 'Edge'}</th><th>${lang === 'vi' ? 'Trọng số' : 'Weight'}</th><th>${lang === 'vi' ? 'Dung lượng' : 'Capacity'}</th>${result?.algorithm === 'max-flow' ? `<th>${lang === 'vi' ? 'Luồng' : 'Flow'}</th>` : ''}<th>${lang === 'vi' ? 'Trạng thái' : 'Status'}</th></tr></thead>
      <tbody>${edgeRows}</tbody>
    </table>
  </section>
</body>
</html>`;
}
