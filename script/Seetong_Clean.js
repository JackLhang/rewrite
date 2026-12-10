/**
 * Seetong（视洞）去广告脚本 v2
 *
 * 覆盖广告位（按两次抓包确认）：
 *  A. GET app-auth.seetong.com/seetong-client/personal/center/module/info
 *     「我的」页模块表：moduleCode=advertspace 即横幅广告位；va_service.items 含 ai_service(AI保安)/coupon(优惠券)
 *  B. GET .../seetong-sms/advert-space/seetong_app_user_center         我的页横幅（AI保安 Banner）
 *  C. GET .../seetong-sms/advert-space/list/seetong_app_va_service     增值服务条幅（其他服务/发票、算法）
 *  D. GET .../seetong-sms/floating-advert-space                        个人中心浮窗广告
 *  E. GET .../seetong-sms/screen-advert-space                          开屏广告位
 *  F. GET .../seetong-sms/device-list-advert-space                     设备列表页「0元领7天云存周卡」
 *  G. GET .../seetong-mall/device/va_service?type=tencent_cloud_storage
 *     data.vaService 里的 remind / remindText("首月0.99") / redirectUrl 即设备预览页云存推广条
 *  注意：域名有 app-api-cn.seetong.com 与 app-api-cn-bak.seetong.com 两个，脚本两者都处理
 *
 * 原则：只删广告条目或清空广告位数据，保留 code/success/msg 外壳与业务字段；任何异常都原样放行
 */

(function () {
    var body = $response && $response.body;
    if (!body) return $done({});

    var rawUrl = String(($request && $request.url) || '').split('?')[0];

    var arg = ($argument && typeof $argument === 'object') ? $argument : {};
    function on(key, def) {
        var v = arg[key];
        if (v === undefined || v === null) return def;
        if (typeof v === 'boolean') return v;
        return /^(true|1|on|yes)$/i.test(String(v).trim());
    }

    var removeBanner = on('removeBanner', true);              // 我的页横幅（含广告模块）
    var removeAiService = on('removeAiService', true);        // 增值服务 AI保安
    var removeCoupon = on('removeCoupon', true);              // 增值服务 优惠券
    var removeOtherAds = on('removeOtherAds', true);          // 增值服务条幅 / 浮窗 / 开屏
    var removeDeviceListAd = on('removeDeviceListAd', true);  // 设备列表页云存周卡
    var removeCloudPromo = on('removeCloudPromo', true);      // 设备预览页云存推广文案

    var json;
    try {
        json = JSON.parse(body);
    } catch (e) {
        return $done({});
    }
    if (!json || typeof json !== 'object') return $done({});

    // ---------- A. 我的页模块表 ----------
    if (/\/seetong-client\/personal\/center\/module\/info$/.test(rawUrl)) {
        if (!Array.isArray(json.data)) return $done({});

        var changed = false;

        if (removeBanner) {
            var beforeModules = json.data.length;
            json.data = json.data.filter(function (mod) {
                var code = String((mod && mod.moduleCode) || '').toLowerCase();
                return !(code === 'advertspace' || (mod && mod.moduleType === 'advertspace'));
            });
            if (json.data.length !== beforeModules) changed = true;
        }

        var dropItems = [];
        if (removeAiService) dropItems.push('ai_service');
        if (removeCoupon) dropItems.push('coupon');

        if (dropItems.length) {
            var emptied = [];
            json.data.forEach(function (mod) {
                if (!mod || !Array.isArray(mod.items)) return;
                var beforeItems = mod.items.length;
                mod.items = mod.items.filter(function (item) {
                    var code = String((item && item.itemCode) || '').toLowerCase();
                    return dropItems.indexOf(code) === -1;
                });
                if (mod.items.length !== beforeItems) changed = true;
                if (beforeItems > 0 && mod.items.length === 0 &&
                    String(mod.moduleCode || '').toLowerCase() === 'va_service') {
                    emptied.push(mod);
                }
            });
            if (emptied.length) {
                json.data = json.data.filter(function (mod) { return emptied.indexOf(mod) === -1; });
                changed = true;
            }
        }

        return $done(changed ? { body: JSON.stringify(json) } : {});
    }

    // ---------- G. 设备预览页云存推广 ----------
    if (/\/seetong-mall\/device\/va_service$/.test(rawUrl)) {
        if (!removeCloudPromo) return $done({});
        var va = json.data && json.data.vaService;
        if (!va || typeof va !== 'object') return $done({});

        var touched = false;
        if (va.remind !== 0) { va.remind = 0; touched = true; }
        if (va.remindText) { va.remindText = ''; touched = true; }
        if (va.redirectUrl) { va.redirectUrl = ''; touched = true; }

        return $done(touched ? { body: JSON.stringify(json) } : {});
    }

    // ---------- B~F. 广告位接口 ----------
    var isAdSpace =
        /\/seetong-sms\/advert-space\//.test(rawUrl) ||
        /\/seetong-sms\/(floating|screen|device-list)-advert-space$/.test(rawUrl);

    if (isAdSpace) {
        var enable;
        if (/advert-space\/seetong_app_user_center$/.test(rawUrl)) {
            enable = removeBanner;
        } else if (/advert-space\/list\/seetong_app_va_service$/.test(rawUrl)) {
            enable = removeOtherAds;
        } else if (/device-list-advert-space$/.test(rawUrl)) {
            enable = removeDeviceListAd;
        } else {
            enable = removeOtherAds;
        }

        if (!enable) return $done({});
        if (!('data' in json)) return $done({});

        json.data = Array.isArray(json.data) ? [] : null;
        return $done({ body: JSON.stringify(json) });
    }

    return $done({});
})();
