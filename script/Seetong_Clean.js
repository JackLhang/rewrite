/**
 * Seetong（视通）App 去广告脚本 —— Loon
 *
 * 插件里广告位与云存推广位均已改用 [URL Rewrite] 复写拦截（reject-dict / reject-array），
 * 本脚本只负责需要过滤 JSON 数组的「我的」页模块精简：
 *   1. 去掉「优惠券」「AI保安」入口以及「广告位」模块
 *   2. （兜底）视频详情页云存推广文案、广告位伪响应：插件不再挂载，保留以防手动改用脚本挂载
 *
 * 兼容挂载方式：
 *   http-request  <广告位>        （伪响应，省流量，可选）
 *   http-response <我的页/云存>   （requires-body=true）
 *
 * 两个阶段共用一个脚本：有 $response 时按响应体处理，否则按请求拦截处理。
 */

const EMPTY_OBJECT = '{"code":200,"success":true,"msg":"操作成功","data":null}';
const EMPTY_ARRAY = '{"code":200,"success":true,"msg":"操作成功","data":[]}';

const JSON_HEADERS = {
  'Content-Type': 'application/json;charset=UTF-8',
  'Connection': 'close'
};

// 广告位：seetong-sms/screen-advert-space、device-list-advert-space、floating-advert-space
//        以及 seetong-sms/advert-space/{code} 与 seetong-sms/advert-space/list/{code}
const RE_AD_SPACE = /\/seetong-sms\/(screen-advert-space|device-list-advert-space|floating-advert-space|advert-space)(\/|$|\?)/i;
const RE_AD_SPACE_LIST = /\/seetong-sms\/advert-space\/list\//i;

// 「我的」页模块
const RE_MY_MODULES = /\/seetong-client\/personal\/center\/module\/info/i;
// 云存增值服务详情
const RE_VA_SERVICE = /\/seetong-mall\/device\/va_service/i;

// 要精简的模块 / 入口
const DROP_MODULE_CODES = ['advertspace'];
const DROP_MODULE_NAMES = ['广告位'];
const DROP_ITEM_CODES = ['coupon', 'ai_service'];
const DROP_ITEM_NAMES = /优惠券|AI\s*保安/i;

const url = ($request && $request.url) || '';
const atResponseStage = typeof $response !== 'undefined' && $response;

/* ------------------------------ 响应阶段 ------------------------------ */
function handleResponse() {
  const body = ($response && $response.body) || '';
  let obj;

  try {
    obj = JSON.parse(body);
  } catch (e) {
    console.log('SeetongAD: 非 JSON 响应，原样放行 ' + url);
    return $done({});
  }

  // 1) 「我的」页：精简增值服务入口，去掉广告位模块
  if (RE_MY_MODULES.test(url)) {
    const modules = Array.isArray(obj.data) ? obj.data : [];
    obj.data = modules
      .filter(function (m) {
        if (!m) return false;
        if (DROP_MODULE_CODES.indexOf(m.moduleCode) !== -1) return false;
        if (DROP_MODULE_NAMES.indexOf(m.moduleName) !== -1) return false;
        // 注意：增值服务模块的 bannerUrl 也指向 advert-space/list，不能按 URL 过滤
        return true;
      })
      .map(function (m) {
        if (Array.isArray(m.items)) {
          m.items = m.items
            .filter(function (it) {
              if (!it) return false;
              if (DROP_ITEM_CODES.indexOf(it.itemCode) !== -1) return false;
              if (it.itemName && DROP_ITEM_NAMES.test(it.itemName)) return false;
              return true;
            })
            .map(function (it, i) {
              it.seq = i + 1;
              return it;
            });
        }
        return m;
      });
    console.log('SeetongAD: 我的页已精简，剩余模块 ' + obj.data.map(function (m) { return m.moduleCode; }).join(','));
    return $done({ body: JSON.stringify(obj) });
  }

  // 2) 视频详情页云存推广文案（首月 0.99 / 低价购云存）
  if (RE_VA_SERVICE.test(url) && /type=tencent_cloud_storage/i.test(url)) {
    const va = obj && obj.data && obj.data.vaService;
    if (va) {
      va.remindText = '';
      va.remind = 0;
      va.redirectUrl = '';
      console.log('SeetongAD: 已清空云存推广文案');
    }
    return $done({ body: JSON.stringify(obj) });
  }

  // 3) 兜底：其它广告位若被挂到响应阶段，同样清空
  if (RE_AD_SPACE.test(url)) {
    return $done({
      body: RE_AD_SPACE_LIST.test(url) ? EMPTY_ARRAY : EMPTY_OBJECT
    });
  }

  return $done({});
}

/* ------------------------------ 请求阶段 ------------------------------ */
function handleRequest() {
  if (!RE_AD_SPACE.test(url)) {
    return $done({});
  }
  const body = RE_AD_SPACE_LIST.test(url) ? EMPTY_ARRAY : EMPTY_OBJECT;
  console.log('SeetongAD: 拦截广告位 ' + url);
  return $done({
    response: {
      status: 200,
      headers: JSON_HEADERS,
      body: body
    }
  });
}

if (atResponseStage) {
  handleResponse();
} else {
  handleRequest();
}
