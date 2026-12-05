// 融合版页面翻译脚本生成器
// 融合上游 A (translator.js v0.1.5) 与上游 B (dom-script.mjs) 的全部机制:
//   A: 精细排除区 / 品牌保护 / 父元素缓存 / shadow DOM 扫描 / 可见性重扫 / 用量刷新桥 / 空白保留
//   B: 相邻文本节点合并匹配 / attributes observer / 队列分片批处理 / 版本戳重建 / 热重载
//   融合新增: devin-language localStorage 引导(激活原生 i18n 中文层)
export function buildScript(dict, regexRules) {
  return `
(function(){
  'use strict';
  // ---- 原生中文层引导: 写入语言偏好(下次重载/重启时 webapp 原生加载中文资源) ----
  try { if (localStorage.getItem('devin-language') !== 'zh') localStorage.setItem('devin-language', 'zh'); } catch(e){}

  // 首屏硬编码英文防闪变: 新出现的 webapp root 先保持透明, 由本模块扫描翻译后打 data-devin-zh-visible 标记再显示。
  // 只作用于 React/webapp 根节点, 不隐藏 VS Code 内核菜单和启动页。
  var BOOT_ROOT_SEL='article.windsurf-onboarding,.ws-onb-root,.devin-app-root,.chat-client-root,.windsurf-welcome-root';
  if (!window.__DEVIN_ZH_BOOT_STYLE__){
    var __bootStyle=document.createElement('style');
    __bootStyle.textContent=BOOT_ROOT_SEL+'{opacity:0!important;pointer-events:none!important}'+
      'article.windsurf-onboarding[data-devin-zh-visible],.ws-onb-root[data-devin-zh-visible],.devin-app-root[data-devin-zh-visible],.chat-client-root[data-devin-zh-visible],.windsurf-welcome-root[data-devin-zh-visible]{opacity:1!important;pointer-events:auto!important}';
    (document.documentElement||document.head||document.body).appendChild(__bootStyle);
    window.__DEVIN_ZH_BOOT_STYLE__=__bootStyle;
  }

  window.__DEVIN_ZH_DICT__ = ${JSON.stringify(dict)};
  window.__DEVIN_ZH_REGEX_SRC__ = ${JSON.stringify(regexRules)};
  window.__DEVIN_ZH_COUNT__ = window.__DEVIN_ZH_COUNT__ || 0;

  var DICT = window.__DEVIN_ZH_DICT__;
  var REGEX = [];
  for (var ri = 0; ri < window.__DEVIN_ZH_REGEX_SRC__.length; ri++) {
    try { REGEX.push([new RegExp(window.__DEVIN_ZH_REGEX_SRC__[ri][0]), window.__DEVIN_ZH_REGEX_SRC__[ri][1]]); } catch(e){}
  }

  // ---- 排除区(上游 A 超集): 会话正文/Markdown/编辑器/终端/数据列表/市场卡片 ----
  var TEXT_EXCLUDE =
    'script,style,code,pre,kbd,samp,textarea,' +
    '[contenteditable="true"],[contenteditable=""],' +
    '.monaco-editor,.monaco-diff-editor,.view-lines,.xterm,' +
    '[data-transcript-row-key],[data-message-author],' +
    '[data-testid="transcript-agent-message"],[data-testid="transcript-user-message"],' +
    '[data-testid="transcript-initial-user-message"],[data-testid="transcript-plan-content"],' +
    '[data-testid="transcript-session-recap"],[data-testid="transcript-todo-steps"],' +
    '[data-testid="transcript-worklog-row"],' +
    '[data-testid="transcript-shell-card-command"],[data-testid="transcript-shell-card-output"],' +
    '[data-testid="transcript-shell-card-error"],[data-testid="transcript-shell-run-output"],' +
    '[data-testid="transcript-shell-expanded-command"],' +
    '[data-testid="transcript-tool-permission-command"],[data-testid="transcript-git-stack"],' +
    '[data-testid="transcript-pr-stack"],[data-testid="transcript-stack-member-state"],' +
    '[data-testid="transcript-status-completed-pr"],' +
    '[class*="prose"],.markdown-body,[class*="markdown"],[class*="Markdown"],' +
    '[data-markdown],[data-streamdown],acp-markdown,.acp-markdown,[data-slate-editor],' +
    '.extensions-viewlet,.extension-editor,.monaco-tl-row,.monaco-list-row,.monaco-hover,' +
    '.ws-onb-tp-snippet,' +
    '[class*="grid-cols-["] > [class*="cursor-pointer"],[id^="mcp-installation-"],' +
    '[data-devin-zh-skip]';
  var ATTRS = ['title','aria-label','placeholder','data-tooltip-content','data-tooltip','alt','label'];

  // ---- 品牌/产品名保护(上游 A) ----
  var SKIP_EXACT = new Set([
    'Devin','Cascade','Agent','Agents','Editor','VS Code','Slack','GitHub','Jira','Linear',
    'MCP','ACP','CLI','API','PR','IDE','DeepWiki','Codemap','Codemaps','Lifeguard',
    'Space','Spaces','Worktree','SWE-1.7','SWE-2','Ultra','Lite'
  ]);

  function normalizePunctuation(t){
    return t.replace(/[’‘]/g,\"'\").replace(/[“”]/g,'\"').replace(/…/g,'...');
  }

  function convert(t){
    if (Object.prototype.hasOwnProperty.call(DICT, t)) return DICT[t];
    var normalized=normalizePunctuation(t);
    if (normalized!==t && Object.prototype.hasOwnProperty.call(DICT, normalized)) return DICT[normalized];
    if (!/[A-Za-z0-9]/.test(t)) return null;   // 正则全锚定英数, 纯中文/标点不可能命中
    for (var i=0;i<REGEX.length;i++){
      if (REGEX[i][0].test(t)) return t.replace(REGEX[i][0], REGEX[i][1]);
    }
    return null;
  }

  function translateText(text){
    if (!text) return text;
    var lead = text.match(/^\\s*/)[0], trail = text.match(/\\s*$/)[0];
    var core = text.trim();
    if (!core) return text;
    if (core.length < 2 && !Object.prototype.hasOwnProperty.call(DICT, core)) return text;
    if (SKIP_EXACT.has(core)) return text;
    var hit = convert(core);
    return hit === null ? text : lead + hit + trail;
  }

  // ---- 相邻文本节点合并匹配(上游 B): React 拆分文案("0"+" MCP server"+"s") ----
  var MERGE_MAX_NODES = 8, MERGE_MAX_CHARS = 300;
  function mergeMatch(n){
    var group=[n], len=n.nodeValue.length, s=n.nextSibling;
    while (s && s.nodeType===3){
      if (group.length>=MERGE_MAX_NODES || len+s.nodeValue.length>MERGE_MAX_CHARS) return;
      group.push(s); len+=s.nodeValue.length; s=s.nextSibling;
    }
    if (group.length<2) return;
    var merged='';
    for (var i=0;i<group.length;i++) merged+=group[i].nodeValue;
    var t=merged.trim();
    if(!t) return;
    if (SKIP_EXACT.has(t)) return;
    var hit=convert(t);
    if (hit===null) return;
    group[0].nodeValue=merged.replace(t, function(){return hit});
    for (var j=1;j<group.length;j++) group[j].nodeValue='';
    window.__DEVIN_ZH_COUNT__++;
  }

  function translateTextNode(node, cache){
    var el=node.parentElement;
    if(!el) return;
    var skip=cache.get(el);
    if (skip===undefined){ skip=Boolean(el.closest(TEXT_EXCLUDE)); cache.set(el, skip); }
    if (skip) return;
    var v=node.nodeValue;
    var t=translateText(v);
    if (t!==v){ node.nodeValue=t; window.__DEVIN_ZH_COUNT__++; return; }
    // 单节点未命中 → 尝试相邻合并
    if (v && v.trim()) mergeMatch(node);
  }

  function translateAttrs(el){
    if (el.closest && el.closest(TEXT_EXCLUDE)) return;
    for (var i=0;i<ATTRS.length;i++){
      var a=ATTRS[i];
      var v=el.getAttribute && el.getAttribute(a);
      if(!v) continue;
      if (a==='placeholder' && el.tagName!=='INPUT' && el.tagName!=='TEXTAREA') continue;
      var t=translateText(v);
      if (t!==v){ el.setAttribute(a,t); window.__DEVIN_ZH_COUNT__++; }
    }
  }

  function markVisible(root){
    if (!root || !root.querySelectorAll) return;
    if (root.nodeType===Node.ELEMENT_NODE && root.matches && root.matches(BOOT_ROOT_SEL)) root.setAttribute('data-devin-zh-visible','1');
    var roots=root.querySelectorAll(BOOT_ROOT_SEL);
    for (var i=0;i<roots.length;i++) roots[i].setAttribute('data-devin-zh-visible','1');
  }

  function scan(root){
    if(!root) return;
    if (root.nodeType===Node.TEXT_NODE){ translateTextNode(root, new Map()); return; }
    if (root.nodeType!==Node.ELEMENT_NODE && root.nodeType!==Node.DOCUMENT_NODE && root.nodeType!==Node.DOCUMENT_FRAGMENT_NODE) return;
    var el=root;
    if (!el.querySelectorAll) return;
    if (el.nodeType===Node.ELEMENT_NODE) translateAttrs(el);
    var sel=ATTRS.map(function(a){return '['+a+']'}).join(',');
    var list=el.querySelectorAll(sel);
    for (var i=0;i<list.length;i++) translateAttrs(list[i]);
    var cache=new Map();
    var walker=document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var n; while((n=walker.nextNode())) translateTextNode(n, cache);
    markVisible(el);
  }

  // shadow DOM 兜底收集(上游 A)
  function collectRoots(node, out){
    if(!node) return out;
    out.push(node);
    var els=node.querySelectorAll ? node.querySelectorAll('*') : [];
    for (var i=0;i<els.length;i++) if (els[i].shadowRoot) collectRoots(els[i].shadowRoot, out);
    return out;
  }

  // ---- 热重载入口(上游 B) ----
  window.__devinZhRun=function(){ scan(document.body); return window.__DEVIN_ZH_COUNT__; };
  window.__devinZhScan=function(nd){
    if(!nd) return;
    if (nd.nodeType===1){ if(nd.isConnected) scan(nd); }
    else if (nd.nodeType===3 && nd.parentElement){
      var cache=new Map(); translateTextNode(nd, cache);
    }
  };
  window.__devinZhRun();

  // ---- 版本戳重建(上游 B): 叠加注入时旧 observer/timer 换芯 ----
  if (window.__DEVIN_ZH_OBS__ && window.__DEVIN_ZH_OBS_STAMP__!==window.__devinZhScan){
    try{ window.__DEVIN_ZH_OBS__.disconnect(); }catch(e){}
    window.__DEVIN_ZH_OBS__=null;
  }
  if (window.__DEVIN_ZH_TIMER__ && window.__DEVIN_ZH_TIMER_STAMP__!==window.__devinZhScan){
    clearInterval(window.__DEVIN_ZH_TIMER__);
    window.__DEVIN_ZH_TIMER__=null;
  }

  if (!window.__DEVIN_ZH_OBS__){
    var __q = window.__DEVIN_ZH_QUEUE__ = window.__DEVIN_ZH_QUEUE__ || [];
    function __schedule(){
      if (window.__DEVIN_ZH_PENDING__) return;
      window.__DEVIN_ZH_PENDING__=true;
      (window.queueMicrotask || function(fn){ Promise.resolve().then(fn); })(__flush);
    }
    function __flush(){
      window.__DEVIN_ZH_PENDING__=null;
      var batch=__q.splice(0,400);
      for (var k=0;k<batch.length;k++) window.__devinZhScan(batch[k]);
      if (__q.length) __schedule();
    }
    window.__DEVIN_ZH_OBS__=new MutationObserver(function(muts){
      for (var i=0;i<muts.length;i++){
        var m=muts[i];
        if (m.type==='attributes'){ __q.push(m.target); continue; }
        var list=m.addedNodes||[];
        for (var j=0;j<list.length;j++) __q.push(list[j]);
        if (m.type==='characterData' && m.target) __q.push(m.target);
      }
      __schedule();
    });
    var __root=document.body||document.documentElement||document;
    window.__DEVIN_ZH_OBS__.observe(__root,{
      childList:true, subtree:true, characterData:true,
      attributes:true, attributeFilter:ATTRS.slice()
    });
    window.__DEVIN_ZH_OBS_STAMP__=window.__devinZhScan;
  }

  // ---- 兜底全扫(含 shadow root), 后台不可见时跳过省资源 ----
  function fullScan(){
    if (document.hidden) return;
    var base=document.body||document.documentElement;
    if(!base) return;
    var roots=collectRoots(base, []);
    for (var i=0;i<roots.length;i++) scan(roots[i]);
  }
  if (!window.__DEVIN_ZH_TIMER__){
    window.__DEVIN_ZH_TIMER__=setInterval(fullScan, 15000);
    window.__DEVIN_ZH_TIMER_STAMP__=window.__devinZhScan;
  }

  // 可见性恢复 → 全扫 + 用量刷新(上游 A)
  if (!window.__DEVIN_ZH_VIS__) {
    window.__DEVIN_ZH_VIS__=true;
    document.addEventListener('visibilitychange', function(){
      if(!document.hidden){ fullScan(); zhRefreshUsage(); }
    });
    setTimeout(function(){ fullScan(); }, 800);
    setTimeout(function(){ fullScan(); }, 2500);
  }

  // ---- 用量实时刷新桥(上游 A): 经 chat-client React fiber 上的 api 触发官方刷新命令 ----
  var zhApi=null;
  function zhIsApi(v){ return v && typeof v==='object' && typeof v.executeCommand==='function' && !!v.windsurfSettingsPage; }
  function zhFindApi(){
    if (zhIsApi(zhApi)) return zhApi;
    var els=document.querySelectorAll('.chat-client-root *');
    for (var i=0;i<els.length && i<80;i++){
      var keys=Object.keys(els[i]);
      var k=null;
      for (var ki=0;ki<keys.length;ki++) if (keys[ki].indexOf('__reactFiber$')===0){ k=keys[ki]; break; }
      if(!k) continue;
      var f=els[i][k], hops=0;
      while(f && hops++<150){
        var v=f.memoizedProps && f.memoizedProps.value;
        if (zhIsApi(v)) return zhApi=v;
        if (v && zhIsApi(v.api)) return zhApi=v.api;
        for (var d=f.dependencies; d; d=d.next){
          for (var c=d.firstContext; c; c=c.next){
            var cv=c.memoizedValue;
            if (zhIsApi(cv)) return zhApi=cv;
            if (cv && zhIsApi(cv.api)) return zhApi=cv.api;
          }
        }
        f=f.return;
      }
    }
    return null;
  }
  function zhRefreshUsage(){
    try{
      var a=zhFindApi();
      if(a) Promise.resolve(a.executeCommand('devin.updatePlanInfo')).catch(function(){ zhApi=null; });
    }catch(e){ zhApi=null; }
  }
  if (!window.__DEVIN_ZH_USAGE_TIMER__){
    window.__DEVIN_ZH_USAGE_TIMER__=setInterval(function(){ if(!document.hidden) zhRefreshUsage(); }, 30000);
    setTimeout(zhRefreshUsage, 5000);
  }

  console.log('[devin-zh-fusion] active on', location.href.slice(0,50), '| dict='+Object.keys(DICT).length+' | regex='+REGEX.length+' | replaced='+window.__DEVIN_ZH_COUNT__);
})();
`;
}
