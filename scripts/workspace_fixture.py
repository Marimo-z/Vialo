bridge = """
  window.__testSettingsGate = new Promise(resolve => window.__startWorkspace = resolve);
  const root = 'C:/写作手记';
  const path = root + '/阅读与写作.md';
  const text = [
    '# 阅读与写作', '', '## 一、把注意力留给文字', '',
    '一篇笔记从一个句子开始。写下观察、保留疑问，再用标题和段落慢慢理清思路。', '',
    '> 让工具退到纸张边缘，让想法留在视线中央。', '',
    '## 二、整理线索', '', '- 为段落添加小标题', '- 用 **强调** 标出关键结论', '',
    '## 三、留待明日', '', '记下下一步要验证的问题。'
  ].join('\\n');
  window.__TAURI_INTERNALS__ = {
    metadata: {currentWindow:{label:'main'}, currentWebview:{label:'main'}},
    transformCallback: () => 1,
    invoke: async (cmd,args) => {
      if (cmd === 'ai_chat_stream') { window.__reviewedRequest = args.request; return 1; }
      if (cmd === 'load_settings') {
        await window.__testSettingsGate;
        return {locale:'zh',theme:'system',sidebarWidth:260, aiPanelWidth:360, recentRoots:[],openTabs:[]};
      }
      if (cmd === 'recover_drafts' || cmd === 'take_pending_open_files') return [];
      if (cmd === 'load_ai_config') return {providers:[{id:'mock',name:'Test',model:'test',preset:'custom',baseUrl:'',apiKey:''}], activeProviderId:'mock'};
      if (cmd === 'workspace_favorites') {
        if (args.paths) window.__favorites = args.paths
        return {paths:window.__favorites ?? null, missing:[]}
      }
      if (cmd === 'read_note') return {text:'---\\ntags: [计划]\\n---\\n[阅读](阅读与写作.md)', lineEnding:'lf'};
      if (cmd === 'list_dir') return [{name:'阅读与写作.md', path, isDir:false},{name:'指南.md',path:root+'/指南.md',isDir:false}];
      if (cmd === 'pick_markdown_file') return {text, path, root, rootChanged:true, lineEnding:'lf'};
    },
    convertFileSrc: value => value,
  };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {unregisterListener() {}};
"""
