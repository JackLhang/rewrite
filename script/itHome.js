/**
 * IT之家 信息流去广告脚本（Loon http-response 脚本）
 *
 * 适配：ITHomeClient 9.56 / iOS，napi.ithome.com 信息流系列接口
 * 接口：/api/news/indexv2/iphone/{appver}
 *       /api/topmenu/getfeeds?topmenuid=xxx
 *       /api/topmenu/getmenufeeds/{menuid}/{page}/iphone/{appver}
 *       /api/newsevent/geteventfeed?forward=true
 *
 * 响应结构：{ success, data: { stamp, hasMore, list: [ { feedType, feedContent } ] } }
 *   feedType 10000 = 普通资讯
 *   feedType 10002 = 轮播 / 横幅
 *   feedType 10003 = 置顶
 *   feedType 10023 = 推广模板卡片（templateName: hongbao / loginGuidePro / ...）
 *   feedType 10029 = 事件日历聚合卡片
 *
 * 安全策略：任何解析失败都原样放行（$done({})），绝不把页面改坏。
 */

(function () {
  'use strict';

  var DEFAULTS = {
    removeAllBanners: true,      // 10002 轮播 / 横幅
    removePinnedArticles: true,  // 10003 置顶
    removeHongbao: true,         // 10023 hongbao 红包条幅（截图里那条「天天开红包」）
    removeEventCalendar: false,  // 10029 事件日历
    removeLoginGuide: false,     // 10023 loginGuidePro 登录引导卡片
    removePromoAll: false        // 10023 其余全部推广模板
  };

  var cfg = {};
  for (var k in DEFAULTS) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULTS, k)) continue;
    cfg[k] = DEFAULTS[k];
  }

  // 读取插件 [Argument] 传入的对象参数（新版语法 script("x.js", {${a}, ${b}})）
  try {
    if ($argument && typeof $argument === 'object' && !Array.isArray($argument)) {
      for (var key in cfg) {
        if (!Object.prototype.hasOwnProperty.call(cfg, key)) continue;
        var v = $argument[key];
        if (typeof v === 'boolean') cfg[key] = v;
        else if (typeof v === 'string') cfg[key] = /^(true|1|on|yes)$/i.test(v.trim());
        else if (typeof v === 'number') cfg[key] = v !== 0;
      }
    }
  } catch (e) {
    /* 参数读取失败时用默认值 */
  }

  function finishUnchanged() {
    $done({});
  }

  var body = $response && $response.body;
  if (typeof body !== 'string' || body.length === 0) {
    finishUnchanged();
    return;
  }

  // 少数情况下上游可能返回 Base64 包裹的正文，直接放行，避免改坏
  var json;
  try {
    json = JSON.parse(body);
  } catch (e) {
    finishUnchanged();
    return;
  }

  var data = json && json.data;
  var list = data && data.list;
  if (!Array.isArray(list) || list.length === 0) {
    finishUnchanged();
    return;
  }

  function templateNameOf(item) {
    var c = (item && item.feedContent) || {};
    return String(c.templateName || '').trim().toLowerCase();
  }

  function shouldRemove(item) {
    if (!item || typeof item !== 'object') return false;
    var type = item.feedType;
    var c = item.feedContent || {};

    switch (type) {
      case 10002:
        return cfg.removeAllBanners;
      case 10003:
        return cfg.removePinnedArticles;
      case 10029:
        return cfg.removeEventCalendar;
      case 10023:
        var tpl = templateNameOf(item);
        if (tpl === 'hongbao') return cfg.removeHongbao;
        if (tpl === 'loginguidepro' || tpl === 'loginguide') return cfg.removeLoginGuide;
        // 事件日历也有走 10023 模板的机型，按原标题兜底
        if (c.id === 5) return cfg.removeLoginGuide;
        return cfg.removePromoAll;
      default:
        return false;
    }
  }

  var kept = [];
  var removed = 0;
  for (var i = 0; i < list.length; i++) {
    if (shouldRemove(list[i])) {
      removed++;
      continue;
    }
    kept.push(list[i]);
  }

  if (removed === 0) {
    finishUnchanged();
    return;
  }

  // 极端情况下（整页都是推广）保留原样，避免出现空白列表
  if (kept.length === 0) {
    console.log('[ITHome去广告] 整页均为推广内容，跳过修改');
    finishUnchanged();
    return;
  }

  data.list = kept;

  var out;
  try {
    out = JSON.stringify(json);
  } catch (e) {
    finishUnchanged();
    return;
  }

  console.log('[ITHome去广告] 移除 ' + removed + ' 项，保留 ' + kept.length + ' 项');
  $done({ body: out });
})();
