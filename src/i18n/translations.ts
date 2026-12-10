export type Language = 'vi' | 'en';

export interface TranslationDictionary {
  app: {
    title: string;
    subtitle: string;
    language: string;
    vietnamese: string;
    english: string;
    theme: string;
    lightTheme: string;
    darkTheme: string;
    settings: string;
    help: string;
    ready: string;
    guideTitle: string;
    guideButton: string;
  };
  algorithms: {
    title: string;
    selectAlgorithm: string;
    dijkstra: string;
    dijkstraDesc: string;
    maxFlow: string;
    maxFlowDesc: string;
    bellmanFord: string;
    bellmanFordDesc: string;
    floydWarshall: string;
    floydWarshallDesc: string;
    kShortestPaths: string;
    kShortestPathsDesc: string;
    kruskal: string;
    kruskalDesc: string;
    prim: string;
    primDesc: string;
    kValue: string;
    directedOnly: string;
    undirectedConverted: string;
  };
  ktrqd: {
    stepTableTitle: string;
    iteration: string;
    step: string;
    selectedVertex: string;
    settledSet: string;
    distances: string;
    predecessor: string;
    explanation: string;
    infinity: string;
    optimalPath: string;
    totalCost: string;
    shortestPathTree: string;
    flowSummary: string;
    maxFlowValue: string;
    augmentingPaths: string;
    pathIndex: string;
    augmentingPath: string;
    bottleneck: string;
    cumulativeFlow: string;
    edgeFlowTable: string;
    edge: string;
    flowCapacity: string;
    utilization: string;
    saturated: string;
    minCutTitle: string;
    minCutCapacity: string;
    sourceSideS: string;
    sinkSideT: string;
    cutEdges: string;
    maxFlowMinCutVerified: string;
    distanceMatrix: string;
    nextMatrix: string;
    rank: string;
    path: string;
    mstEdges: string;
    mstTotalWeight: string;
    passNumber: string;
    relaxedEdges: string;
    routingTable: string;
    nextHop: string;
    destination: string;
    routePath: string;
    status: string;
  };
  canvas: {
    tools: string;
    select: string;
    addNode: string;
    addEdge: string;
    deleteTool: string;
    pan: string;
    zoomIn: string;
    zoomOut: string;
    fitView: string;
    directed: string;
    undirected: string;
    sourceNode: string;
    sinkNode: string;
    swapSourceSink: string;
    layouts: string;
    circularLayout: string;
    forceLayout: string;
    layeredLayout: string;
    nodeLabel: string;
    edgeWeight: string;
    edgeCapacity: string;
    editNode: string;
    editEdge: string;
    deleteSelected: string;
    clearGraph: string;
    undo: string;
    redo: string;
    nodes: string;
    edges: string;
    density: string;
    isDag: string;
    yes: string;
    no: string;
    snapToGrid: string;
  };
  playback: {
    run: string;
    play: string;
    pause: string;
    stepBack: string;
    stepForward: string;
    firstStep: string;
    lastStep: string;
    reset: string;
    speed: string;
    stepCounter: string;
    noStepsYet: string;
  };
  input: {
    presets: string;
    loadPreset: string;
    edgeList: string;
    edgeListPlaceholder: string;
    adjacencyMatrix: string;
    adjacencyMatrixPlaceholder: string;
    jsonData: string;
    randomGraph: string;
    nodeCount: string;
    edgeDensity: string;
    allowNegative: string;
    generate: string;
    applyToGraph: string;
    parseSuccess: string;
    parseError: string;
    loadExample: string;
    presetVideoDijkstra: string;
    presetVideoMaxFlow: string;
    presetLogistics: string;
    presetNegativeWeights: string;
    presetUndirectedMst: string;
  };
  vision: {
    title: string;
    subtitle: string;
    openWizard: string;
    uploadImage: string;
    dropzoneHint: string;
    pasteHint: string;
    modeLabel: string;
    modeOffline: string;
    modeOfflineDesc: string;
    modeAi: string;
    modeAiDesc: string;
    preprocessing: string;
    binarizeThreshold: string;
    detecting: string;
    ocrProgress: string;
    reviewTitle: string;
    detectedNodes: string;
    detectedEdges: string;
    confidence: string;
    lowConfidenceWarning: string;
    reRunDetection: string;
    importToCanvas: string;
    cancel: string;
    noImageSelected: string;
    aiRequiresKey: string;
    fallbackToOffline: string;
    nodeDetectionHint: string;
  };
  whatIf: {
    title: string;
    enableMode: string;
    description: string;
    clickToToggle: string;
    disabledLabel: string;
    disabledNodes: string;
    disabledEdges: string;
    restoreAll: string;
    baselineCost: string;
    currentCost: string;
    deltaCost: string;
    baselineFlow: string;
    currentFlow: string;
    deltaFlow: string;
    rerouted: string;
    sameResult: string;
    disconnected: string;
  };
  settings: {
    title: string;
    description: string;
    visionProvider: string;
    providerAuto: string;
    providerOpenRouter: string;
    providerGemini: string;
    providerOpenAI: string;
    providerOffline: string;
    openrouterKey: string;
    geminiKey: string;
    openaiKey: string;
    openaiBaseUrl: string;
    baseUrlLabel: string;
    visionModel: string;
    testApiKey: string;
    testingApiKey: string;
    apiKeyValid: string;
    apiKeyInvalid: string;
    clearKey: string;
    serverStatus: string;
    offlineOcrStatus: string;
    offlineOcrReady: string;
    save: string;
    saved: string;
    testHealth: string;
    healthy: string;
    unreachable: string;
    keyStoredLocally: string;
  };
  export: {
    title: string;
    markdownReport: string;
    htmlReport: string;
    printPdf: string;
    svgImage: string;
    pngImage: string;
    jsonGraph: string;
    copyMarkdown: string;
    copied: string;
    downloaded: string;
  };
  warnings: {
    negativeWeightsDijkstra: string;
    negativeCycleDetected: string;
    noPathFound: string;
    noFlowPossible: string;
    sameSourceAndSink: string;
    emptyGraph: string;
    disconnectedMst: string;
  };
}

export const translations: Record<Language, TranslationDictionary> = {
  vi: {
    app: {
      title: 'KTRQĐ Graph Studio',
      subtitle: 'Mô phỏng Đường đi ngắn nhất & Luồng cực đại (Kỹ thuật Ra Quyết Định)',
      language: 'Ngôn ngữ',
      vietnamese: 'Tiếng Việt',
      english: 'English',
      theme: 'Giao diện',
      lightTheme: 'Sáng',
      darkTheme: 'Tối',
      settings: 'Cài đặt',
      help: 'Hướng dẫn',
      ready: 'Sẵn sàng',
      guideTitle: 'Hướng dẫn sử dụng KTRQĐ Graph Studio',
      guideButton: 'Hướng dẫn',
    },
    algorithms: {
      title: 'Thuật toán',
      selectAlgorithm: 'Chọn thuật toán',
      dijkstra: 'Dijkstra (Đường đi ngắn nhất)',
      dijkstraDesc: 'Tìm đường đi ngắn nhất từ đỉnh nguồn s đến đích z với trọng số không âm và lập bảng lặp KTRQĐ.',
      maxFlow: 'Luồng cực đại & Lát cắt nhỏ nhất (Edmonds-Karp)',
      maxFlowDesc: 'Tìm luồng cực đại từ s đến z qua đường tăng luồng BFS và xác định lát cắt cực tiểu (S, T).',
      bellmanFord: 'Bellman-Ford (Hỗ trợ trọng số âm)',
      bellmanFordDesc: 'Tính đường đi ngắn nhất cho phép cạnh âm và phát hiện chu trình âm.',
      floydWarshall: 'Floyd-Warshall (Mọi cặp đỉnh)',
      floydWarshallDesc: 'Xây dựng ma trận khoảng cách ngắn nhất và ma trận truy vết giữa mọi cặp đỉnh.',
      kShortestPaths: 'Yen K-Đường đi ngắn nhất',
      kShortestPathsDesc: 'Tìm K đường đi đơn ngắn nhất khác nhau từ s đến z theo thứ tự chi phí tăng dần.',
      kruskal: 'Kruskal (Cây khung nhỏ nhất - MST)',
      kruskalDesc: 'Sắp xếp cạnh tăng dần và dùng Union-Find để dựng cây khung nhỏ nhất.',
      prim: 'Prim (Cây khung nhỏ nhất - MST)',
      primDesc: 'Mở rộng cây khung nhỏ nhất từ đỉnh nguồn bằng cạnh nối nhỏ nhất.',
      kValue: 'Số đường đi (K)',
      directedOnly: 'Chuyển sang đồ thị có hướng',
      undirectedConverted: 'Diễn giải cạnh dưới dạng vô hướng cho MST',
    },
    ktrqd: {
      stepTableTitle: 'Bảng quá trình lặp chuẩn KTRQĐ',
      iteration: 'Bước lặp',
      step: 'Bước',
      selectedVertex: 'Đỉnh chọn',
      settledSet: 'Tập T (Đã cố định)',
      distances: 'Nhãn khoảng cách [d(v), trước]',
      predecessor: 'Đỉnh trước',
      explanation: 'Diễn giải từng bước',
      infinity: '∞',
      optimalPath: 'Đường đi tối ưu',
      totalCost: 'Tổng chi phí',
      shortestPathTree: 'Cây đường đi ngắn nhất',
      flowSummary: 'Kết quả Luồng cực đại',
      maxFlowValue: 'Giá trị luồng cực đại (Fmax)',
      augmentingPaths: 'Các đường tăng luồng (BFS)',
      pathIndex: 'Lần',
      augmentingPath: 'Đường tăng luồng',
      bottleneck: 'Nút cổ chai (Δ)',
      cumulativeFlow: 'Luồng tích lũy',
      edgeFlowTable: 'Chi tiết luồng trên từng cung',
      edge: 'Cung',
      flowCapacity: 'Luồng / Khả năng thông qua',
      utilization: 'Tỉ lệ sử dụng',
      saturated: 'Bão hòa',
      minCutTitle: 'Lát cắt cực tiểu (Min-Cut)',
      minCutCapacity: 'Khả năng thông qua lát cắt',
      sourceSideS: 'Tập nguồn S',
      sinkSideT: 'Tập đích T',
      cutEdges: 'Các cung thuộc lát cắt (S → T)',
      maxFlowMinCutVerified: 'Định lý Max-Flow = Min-Cut được thỏa mãn',
      distanceMatrix: 'Ma trận khoảng cách D',
      nextMatrix: 'Ma trận truy vết P',
      rank: 'Hạng',
      path: 'Đường đi',
      mstEdges: 'Các cạnh thuộc cây khung nhỏ nhất',
      mstTotalWeight: 'Tổng trọng số MST',
      passNumber: 'Lượt',
      relaxedEdges: 'Cung được cập nhật',
      routingTable: 'Bảng định tuyến',
      nextHop: 'Bước kế tiếp',
      destination: 'Đích',
      routePath: 'Tuyến đường',
      status: 'Trạng thái',
    },
    canvas: {
      tools: 'Công cụ vẽ',
      select: 'Chọn / Di chuyển',
      addNode: 'Thêm đỉnh',
      addEdge: 'Thêm cung',
      deleteTool: 'Xóa đối tượng',
      pan: 'Kéo vùng nhìn',
      zoomIn: 'Phóng to',
      zoomOut: 'Thu nhỏ',
      fitView: 'Vừa khung hình',
      directed: 'Có hướng',
      undirected: 'Vô hướng',
      sourceNode: 'Đỉnh nguồn (s)',
      sinkNode: 'Đỉnh đích (z)',
      swapSourceSink: 'Đổi s ↔ z',
      layouts: 'Bố cục',
      circularLayout: 'Vòng tròn',
      forceLayout: 'Tự động (Lực)',
      layeredLayout: 'Phân tầng (s → z)',
      nodeLabel: 'Tên đỉnh',
      edgeWeight: 'Trọng số',
      edgeCapacity: 'Khả năng thông qua',
      editNode: 'Sửa đỉnh',
      editEdge: 'Sửa cung',
      deleteSelected: 'Xóa mục đã chọn',
      clearGraph: 'Xóa toàn bộ',
      undo: 'Hoàn tác',
      redo: 'Làm lại',
      nodes: 'Đỉnh',
      edges: 'Cung',
      density: 'Mật độ',
      isDag: 'Đồ thị DAG',
      yes: 'Có',
      no: 'Không',
      snapToGrid: 'Bám lưới',
    },
    playback: {
      run: 'Chạy thuật toán',
      play: 'Phát từng bước',
      pause: 'Tạm dừng',
      stepBack: 'Bước trước',
      stepForward: 'Bước sau',
      firstStep: 'Về đầu',
      lastStep: 'Đến cuối',
      reset: 'Đặt lại',
      speed: 'Tốc độ',
      stepCounter: 'Bước {current} / {total}',
      noStepsYet: 'Nhấn "Chạy thuật toán" hoặc bật tự động để xem từng bước.',
    },
    input: {
      presets: 'Bài mẫu',
      loadPreset: 'Nạp bài mẫu',
      edgeList: 'Danh sách cung',
      edgeListPlaceholder: 'Mỗi dòng: nguồn đích trọng_số\nVí dụ:\n1 2 3\n2 5 1\n5 4 6',
      adjacencyMatrix: 'Ma trận kề',
      adjacencyMatrixPlaceholder: 'Nhập ma trận NxN phân tách bởi dấu cách hoặc tab (0 hoặc INF cho không nối)',
      jsonData: 'JSON',
      randomGraph: 'Sinh đồ thị ngẫu nhiên',
      nodeCount: 'Số đỉnh',
      edgeDensity: 'Mật độ cạnh',
      allowNegative: 'Cho phép trọng số âm',
      generate: 'Sinh đồ thị',
      applyToGraph: 'Áp dụng vào đồ thị',
      parseSuccess: 'Đã cập nhật đồ thị thành công',
      parseError: 'Lỗi định dạng dữ liệu',
      loadExample: 'Nạp thử vào đồ thị',
      presetVideoDijkstra: 'Bài mẫu 1 — Đường đi ngắn nhất (Dijkstra)',
      presetVideoMaxFlow: 'Bài mẫu 2 — Luồng cực đại (Max Flow)',
      presetLogistics: 'Bài mẫu 3 — Chuỗi cung ứng (8 đỉnh)',
      presetNegativeWeights: 'Bài mẫu 4 — Trọng số âm (Bellman-Ford)',
      presetUndirectedMst: 'Bài mẫu 5 — Cây khung nhỏ nhất (MST)',
    },
    vision: {
      title: 'Nhận diện đồ thị từ ảnh / vẽ tay',
      subtitle: 'Tải lên ảnh chụp bảng, đề bài hoặc hình vẽ tay để trích xuất đỉnh, cung và trọng số.',
      openWizard: 'Quét ảnh vẽ tay',
      uploadImage: 'Chọn tệp ảnh',
      dropzoneHint: 'Kéo thả ảnh PNG/JPG vào đây hoặc nhấn để chọn tệp',
      pasteHint: 'Bạn cũng có thể nhấn Ctrl+V để dán ảnh trực tiếp',
      modeLabel: 'Chế độ nhận diện',
      modeOffline: 'OCR Offline (Tesseract.js + OpenCV)',
      modeOfflineDesc: 'Chạy hoàn toàn trên máy, không cần Internet hay API key.',
      modeAi: 'AI Vision (API Key)',
      modeAiDesc: 'Hỗ trợ OpenRouter, OpenAI-compatible & Gemini; độ chính xác cao cho chữ viết tay và mũi tên cong.',
      preprocessing: 'Tiền xử lý ảnh',
      binarizeThreshold: 'Ngưỡng nhị phân hóa',
      detecting: 'Đang phân tích hình ảnh...',
      ocrProgress: 'Đang nhận diện nhãn và trọng số',
      reviewTitle: 'Kiểm tra & hiệu chỉnh trước khi nhập',
      detectedNodes: 'Đỉnh nhận diện được',
      detectedEdges: 'Cung nhận diện được',
      confidence: 'Độ tin cậy',
      lowConfidenceWarning: 'Có đối tượng độ tin cậy thấp — vui lòng kiểm tra lại giá trị.',
      reRunDetection: 'Nhận diện lại',
      importToCanvas: 'Nhập vào Canvas',
      cancel: 'Hủy',
      noImageSelected: 'Chưa chọn ảnh',
      aiRequiresKey: 'Chế độ AI Vision cần API Key trong Cài đặt.',
      fallbackToOffline: 'Đang chuyển sang nhận diện Offline...',
      nodeDetectionHint: 'Kéo đỉnh trên ảnh xem trước hoặc sửa nhãn trực tiếp trong bảng bên cạnh.',
    },
    whatIf: {
      title: 'Phân tích Giả định (What-If)',
      enableMode: 'Bật chế độ What-If',
      description: 'Nhấp vào cung hoặc đỉnh để tạm vô hiệu hóa (mô phỏng sự cố nghẽn/đứt tuyến) và so sánh kết quả với phương án gốc.',
      clickToToggle: 'Nhấp cung/đỉnh trên canvas để bật/tắt',
      disabledLabel: 'Đã vô hiệu hóa',
      disabledNodes: 'Đỉnh bị khóa',
      disabledEdges: 'Cung bị khóa',
      restoreAll: 'Khôi phục tất cả',
      baselineCost: 'Chi phí gốc',
      currentCost: 'Chi phí hiện tại',
      deltaCost: 'Chênh lệch chi phí',
      baselineFlow: 'Luồng gốc',
      currentFlow: 'Luồng hiện tại',
      deltaFlow: 'Chênh lệch luồng',
      rerouted: 'Đã tìm tuyến thay thế',
      sameResult: 'Kết quả không đổi',
      disconnected: 'Mất kết nối tới đích',
    },
    settings: {
      title: 'Cài đặt hệ thống & API',
      description: 'Cấu hình khóa API cho chế độ AI Vision (OpenRouter / OpenAI-compatible / Gemini) và kiểm tra OCR Offline.',
      visionProvider: 'Nhà cung cấp AI Vision',
      providerAuto: 'Tự động (Ưu tiên Key có sẵn)',
      providerOpenRouter: 'OpenRouter (OpenAI-Compatible)',
      providerGemini: 'Google Gemini',
      providerOpenAI: 'OpenAI / Tương thích',
      providerOffline: 'Chỉ dùng Offline OCR',
      openrouterKey: 'OpenRouter API Key',
      geminiKey: 'Gemini API Key',
      openaiKey: 'OpenAI API Key',
      openaiBaseUrl: 'OpenAI Base URL (tùy chọn)',
      baseUrlLabel: 'Base URL (tương thích OpenAI)',
      visionModel: 'Model Vision',
      testApiKey: 'Kiểm tra API Key',
      testingApiKey: 'Đang kiểm tra...',
      apiKeyValid: 'Kết nối API Key hợp lệ',
      apiKeyInvalid: 'API Key không hợp lệ hoặc lỗi kết nối',
      clearKey: 'Xóa key',
      serverStatus: 'Trạng thái Backend',
      offlineOcrStatus: 'Bộ OCR Offline',
      offlineOcrReady: 'Đã sẵn sàng (/ocr/eng.traineddata.gz)',
      save: 'Lưu cài đặt',
      saved: 'Đã lưu cài đặt',
      testHealth: 'Kiểm tra kết nối',
      healthy: 'Đang hoạt động',
      unreachable: 'Không kết nối được server (vẫn chạy tốt ở chế độ client)',
      keyStoredLocally: 'Khóa API được lưu cục bộ trên trình duyệt (localStorage) và gửi trực tiếp tới nhà cung cấp AI đã chọn khi nhận diện ảnh.',
    },
    export: {
      title: 'Xuất báo cáo & Hình ảnh',
      markdownReport: 'Xuất báo cáo Markdown (.md)',
      htmlReport: 'Xuất báo cáo HTML (.html)',
      printPdf: 'In / Lưu PDF',
      svgImage: 'Tải ảnh vector (.svg)',
      pngImage: 'Tải ảnh PNG (.png)',
      jsonGraph: 'Xuất dữ liệu JSON (.json)',
      copyMarkdown: 'Sao chép Markdown',
      copied: 'Đã sao chép vào bộ nhớ tạm',
      downloaded: 'Đã tải xuống tệp',
    },
    warnings: {
      negativeWeightsDijkstra: 'Phát hiện cạnh có trọng số âm! Dijkstra không đảm bảo đúng — hãy chuyển sang Bellman-Ford.',
      negativeCycleDetected: 'Phát hiện chu trình âm trong đồ thị! Không tồn tại đường đi ngắn nhất hữu hạn.',
      noPathFound: 'Không tồn tại đường đi từ đỉnh nguồn đến đỉnh đích.',
      noFlowPossible: 'Không thể đẩy thêm luồng từ nguồn đến đích (Fmax = 0).',
      sameSourceAndSink: 'Đỉnh nguồn và đỉnh đích đang trùng nhau.',
      emptyGraph: 'Đồ thị hiện đang trống. Hãy thêm đỉnh hoặc nạp bài mẫu.',
      disconnectedMst: 'Đồ thị không liên thông — kết quả trả về là rừng khung nhỏ nhất.',
    },
  },
  en: {
    app: {
      title: 'KTRQĐ Graph Studio',
      subtitle: 'Shortest Path & Max Flow Visualizer (Decision Science)',
      language: 'Language',
      vietnamese: 'Tiếng Việt',
      english: 'English',
      theme: 'Theme',
      lightTheme: 'Light',
      darkTheme: 'Dark',
      settings: 'Settings',
      help: 'Help',
      ready: 'Ready',
      guideTitle: 'KTRQĐ Graph Studio Guide',
      guideButton: 'Guide',
    },
    algorithms: {
      title: 'Algorithm',
      selectAlgorithm: 'Select algorithm',
      dijkstra: 'Dijkstra (Shortest Path)',
      dijkstraDesc: 'Finds shortest path from source s to sink z with non-negative weights and generates the KTRQĐ step table.',
      maxFlow: 'Max Flow & Min-Cut (Edmonds-Karp)',
      maxFlowDesc: 'Computes maximum s-z flow via BFS augmenting paths and identifies the exact Min-Cut (S, T).',
      bellmanFord: 'Bellman-Ford (Negative Weights)',
      bellmanFordDesc: 'Supports negative edge weights and detects reachable negative-weight cycles.',
      floydWarshall: 'Floyd-Warshall (All-Pairs)',
      floydWarshallDesc: 'Computes all-pairs shortest distance and next-hop predecessor matrices.',
      kShortestPaths: "Yen's K-Shortest Paths",
      kShortestPathsDesc: 'Finds K distinct loopless shortest paths from s to z ordered by total cost.',
      kruskal: 'Kruskal (Minimum Spanning Tree)',
      kruskalDesc: 'Sorts edges by weight and builds an MST using Union-Find.',
      prim: 'Prim (Minimum Spanning Tree)',
      primDesc: 'Grows an MST outward from the source vertex using the minimum frontier edge.',
      kValue: 'Number of paths (K)',
      directedOnly: 'Switched to directed graph mode',
      undirectedConverted: 'Edges are treated as undirected for MST',
    },
    ktrqd: {
      stepTableTitle: 'KTRQĐ Iteration Table',
      iteration: 'Iter',
      step: 'Step',
      selectedVertex: 'Selected',
      settledSet: 'Settled Set T',
      distances: 'Labels [d(v), prev]',
      predecessor: 'Prev',
      explanation: 'Step Explanation',
      infinity: '∞',
      optimalPath: 'Optimal Path',
      totalCost: 'Total Cost',
      shortestPathTree: 'Shortest-Path Tree',
      flowSummary: 'Max Flow Summary',
      maxFlowValue: 'Maximum Flow (Fmax)',
      augmentingPaths: 'Augmenting Paths (BFS)',
      pathIndex: '#',
      augmentingPath: 'Augmenting Path',
      bottleneck: 'Bottleneck (Δ)',
      cumulativeFlow: 'Cumulative Flow',
      edgeFlowTable: 'Per-Edge Flow Breakdown',
      edge: 'Edge',
      flowCapacity: 'Flow / Capacity',
      utilization: 'Utilization',
      saturated: 'Saturated',
      minCutTitle: 'Minimum Cut (S, T)',
      minCutCapacity: 'Min-Cut Capacity',
      sourceSideS: 'Source Set S',
      sinkSideT: 'Sink Set T',
      cutEdges: 'Cut Edges (S → T)',
      maxFlowMinCutVerified: 'Max-Flow Min-Cut Theorem verified',
      distanceMatrix: 'Distance Matrix D',
      nextMatrix: 'Next-Hop Matrix P',
      rank: 'Rank',
      path: 'Path',
      mstEdges: 'Minimum Spanning Tree Edges',
      mstTotalWeight: 'MST Total Weight',
      passNumber: 'Pass',
      relaxedEdges: 'Relaxed Edges',
      routingTable: 'Routing Table',
      nextHop: 'Next Hop',
      destination: 'Destination',
      routePath: 'Route',
      status: 'Status',
    },
    canvas: {
      tools: 'Canvas Tools',
      select: 'Select / Move',
      addNode: 'Add Node',
      addEdge: 'Add Edge',
      deleteTool: 'Delete',
      pan: 'Pan Canvas',
      zoomIn: 'Zoom In',
      zoomOut: 'Zoom Out',
      fitView: 'Fit View',
      directed: 'Directed',
      undirected: 'Undirected',
      sourceNode: 'Source (s)',
      sinkNode: 'Sink (z)',
      swapSourceSink: 'Swap s ↔ z',
      layouts: 'Layouts',
      circularLayout: 'Circular',
      forceLayout: 'Force-Directed',
      layeredLayout: 'Layered (s → z)',
      nodeLabel: 'Node Label',
      edgeWeight: 'Weight',
      edgeCapacity: 'Capacity',
      editNode: 'Edit Node',
      editEdge: 'Edit Edge',
      deleteSelected: 'Delete Selected',
      clearGraph: 'Clear Graph',
      undo: 'Undo',
      redo: 'Redo',
      nodes: 'Nodes',
      edges: 'Edges',
      density: 'Density',
      isDag: 'DAG',
      yes: 'Yes',
      no: 'No',
      snapToGrid: 'Snap to Grid',
    },
    playback: {
      run: 'Run Algorithm',
      play: 'Auto Play',
      pause: 'Pause',
      stepBack: 'Prev Step',
      stepForward: 'Next Step',
      firstStep: 'First Step',
      lastStep: 'Last Step',
      reset: 'Reset',
      speed: 'Speed',
      stepCounter: 'Step {current} / {total}',
      noStepsYet: 'Click "Run Algorithm" to inspect step-by-step execution.',
    },
    input: {
      presets: 'Presets',
      loadPreset: 'Load Preset',
      edgeList: 'Edge List',
      edgeListPlaceholder: 'One per line: source target weight\nExample:\n1 2 3\n2 5 1\n5 4 6',
      adjacencyMatrix: 'Adjacency Matrix',
      adjacencyMatrixPlaceholder: 'Enter an NxN space/tab-separated matrix (0 or INF for no edge)',
      jsonData: 'JSON',
      randomGraph: 'Random Graph Generator',
      nodeCount: 'Nodes',
      edgeDensity: 'Edge Density',
      allowNegative: 'Allow Negative Weights',
      generate: 'Generate Graph',
      applyToGraph: 'Apply to Graph',
      parseSuccess: 'Graph updated successfully',
      parseError: 'Invalid input format',
      loadExample: 'Load into graph',
      presetVideoDijkstra: 'Sample 1 — Shortest Path (Dijkstra)',
      presetVideoMaxFlow: 'Sample 2 — Max Flow & Min-Cut',
      presetLogistics: 'Sample 3 — Supply Chain (8 Nodes)',
      presetNegativeWeights: 'Sample 4 — Negative Weights (Bellman-Ford)',
      presetUndirectedMst: 'Sample 5 — Minimum Spanning Tree (MST)',
    },
    vision: {
      title: 'Hand-Drawn Graph Scanner',
      subtitle: 'Upload a photo or sketch of a graph to extract vertices, directed/undirected edges, and weights.',
      openWizard: 'Scan Hand-Drawn Graph',
      uploadImage: 'Choose Image',
      dropzoneHint: 'Drag & drop a PNG/JPG image here, or click to browse',
      pasteHint: 'You can also press Ctrl+V to paste an image from clipboard',
      modeLabel: 'Recognition Mode',
      modeOffline: 'Offline OCR (Tesseract.js + Canvas CV)',
      modeOfflineDesc: 'Runs 100% locally in browser, no internet or API key needed.',
      modeAi: 'AI Vision (API Key)',
      modeAiDesc: 'Supports OpenRouter, OpenAI-compatible & Gemini for messy handwriting and curved arrows.',
      preprocessing: 'Image Preprocessing',
      binarizeThreshold: 'Binarization Threshold',
      detecting: 'Analyzing graph image...',
      ocrProgress: 'Recognizing vertex labels & weights',
      reviewTitle: 'Review & Edit Detected Graph',
      detectedNodes: 'Detected Vertices',
      detectedEdges: 'Detected Edges',
      confidence: 'Confidence',
      lowConfidenceWarning: 'Some detections have low confidence — please verify before importing.',
      reRunDetection: 'Re-run Detection',
      importToCanvas: 'Import to Canvas',
      cancel: 'Cancel',
      noImageSelected: 'No image selected',
      aiRequiresKey: 'AI Vision requires an API key in Settings.',
      fallbackToOffline: 'Falling back to Offline OCR...',
      nodeDetectionHint: 'Adjust coordinates or edit labels/weights directly before importing.',
    },
    whatIf: {
      title: 'What-If Disruption Analysis',
      enableMode: 'Enable What-If Mode',
      description: 'Click any node or edge to temporarily disable it and compare rerouted cost or flow capacity against baseline.',
      clickToToggle: 'Click edges or nodes on canvas to toggle',
      disabledLabel: 'Disabled',
      disabledNodes: 'Disabled Nodes',
      disabledEdges: 'Disabled Edges',
      restoreAll: 'Restore All',
      baselineCost: 'Baseline Cost',
      currentCost: 'Current Cost',
      deltaCost: 'Cost Delta',
      baselineFlow: 'Baseline Flow',
      currentFlow: 'Current Flow',
      deltaFlow: 'Flow Delta',
      rerouted: 'Rerouted',
      sameResult: 'Unchanged',
      disconnected: 'Sink Unreachable',
    },
    settings: {
      title: 'System & API Settings',
      description: 'Configure optional AI Vision API keys (OpenRouter / OpenAI-compatible / Gemini) and check offline OCR availability.',
      visionProvider: 'AI Vision Provider',
      providerAuto: 'Auto (Use Available Key)',
      providerOpenRouter: 'OpenRouter (OpenAI-Compatible)',
      providerGemini: 'Google Gemini',
      providerOpenAI: 'OpenAI / Compatible',
      providerOffline: 'Offline OCR Only',
      openrouterKey: 'OpenRouter API Key',
      geminiKey: 'Gemini API Key',
      openaiKey: 'OpenAI API Key',
      openaiBaseUrl: 'OpenAI Base URL (optional)',
      baseUrlLabel: 'Base URL (OpenAI-compatible)',
      visionModel: 'Vision Model',
      testApiKey: 'Test API Key',
      testingApiKey: 'Testing...',
      apiKeyValid: 'API Key valid',
      apiKeyInvalid: 'Invalid API Key or connection error',
      clearKey: 'Clear key',
      serverStatus: 'Backend Status',
      offlineOcrStatus: 'Offline OCR Engine',
      offlineOcrReady: 'Ready (/ocr/eng.traineddata.gz)',
      save: 'Save Settings',
      saved: 'Settings saved',
      testHealth: 'Test Connection',
      healthy: 'Connected',
      unreachable: 'Server unreachable (client-side algorithms & offline OCR still work)',
      keyStoredLocally: 'API keys are stored locally in your browser (localStorage) and sent directly to your selected AI provider during image recognition.',
    },
    export: {
      title: 'Export Report & Graphics',
      markdownReport: 'Export Markdown Report (.md)',
      htmlReport: 'Export HTML Report (.html)',
      printPdf: 'Print / Save PDF',
      svgImage: 'Download SVG (.svg)',
      pngImage: 'Download PNG (.png)',
      jsonGraph: 'Export Graph JSON (.json)',
      copyMarkdown: 'Copy Markdown',
      copied: 'Copied to clipboard',
      downloaded: 'File downloaded',
    },
    warnings: {
      negativeWeightsDijkstra: 'Negative edge weight detected! Dijkstra is invalid here — switch to Bellman-Ford.',
      negativeCycleDetected: 'Negative-weight cycle detected! Shortest paths are undefined.',
      noPathFound: 'No path exists from source to sink.',
      noFlowPossible: 'No augmenting path from source to sink (Max Flow = 0).',
      sameSourceAndSink: 'Source and sink vertices are the same.',
      emptyGraph: 'The graph is empty. Add vertices or load a preset.',
      disconnectedMst: 'Graph is disconnected — returning a Minimum Spanning Forest.',
    },
  },
};
