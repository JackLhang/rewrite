// Seetong 去广告 v3 | 2026-12-10 | 若在 Loon 日志看到 "[Seetong-Clean] v3"，说明跑的是这一版
function seetongClean() {
    var body = $response && $response.body;
    if (!body) {
        $done({});
        return;
    }

    var rawUrl = String(($request && $request.url) || '').split('?')[0];

    var arg = ($argument && typeof $argument === 'object') ? $argument : {};
    function on(key, def) {
        var v = arg[key];
        if (v === undefined || v === null) return def;
        if (typeof v === 'boolean') return v;
        return /^(true|1|on|yes)$/i.test(String(v).trim());
    }

    var removeBanner = on('removeBanner', true);
    var removeAiService = on('removeAiService', true);
    var removeCoupon = on('removeCoupon', true);
    var removeOtherAds = on('removeOtherAds', true);
    var removeDeviceListAd = on('removeDeviceListAd', true);
    var removeCloudPromo = on('removeCloudPromo', true);

    var json = null;
    try {
        json = JSON.parse(body);
    } catch (e) {
        $done({});
        return;
    }
    if (!json || typeof json !== 'object') {
        $done({});
        return;
    }

    // A. 我的页模块表：删广告位模块 + AI保安/优惠券入口
    if (/\/seetong-client\/personal\/center\/module\/info$/.test(rawUrl)) {
        if (!Array.isArray(json.data)) {
            $done({});
            return;
        }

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

        if (dropItems.length > 0) {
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
                    String((mod && mod.moduleCode) || '').toLowerCase() === 'va_service') {
                    emptied.push(mod);
                }
            });
            if (emptied.length > 0) {
                json.data = json.data.filter(function (mod) {
                    return emptied.indexOf(mod) === -1;
                });
                changed = true;
            }
        }

        console.log('[Seetong-Clean] v3 module/info removed=' + changed);
        $done(changed ? { body: JSON.stringify(json) } : {});
        return;
    }

    // B. 设备预览页云存推广文案
    if (/\/seetong-mall\/device\/va_service$/.test(rawUrl)) {
        if (!removeCloudPromo) {
            $done({});
            return;
        }
        var va = json.data && json.data.vaService;
        if (!va || typeof va !== 'object') {
            $done({});
            return;
        }

        var touched = false;
        if (va.remind !== 0) { va.remind = 0; touched = true; }
        if (va.remindText) { va.remindText = ''; touched = true; }
        if (va.redirectUrl) { va.redirectUrl = ''; touched = true; }

        console.log('[Seetong-Clean] v3 va_service touched=' + touched);
        $done(touched ? { body: JSON.stringify(json) } : {});
        return;
    }

    // C. 广告位接口：保留外壳，data 清空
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

        if (!enable || !('data' in json)) {
            $done({});
            return;
        }

        json.data = Array.isArray(json.data) ? [] : null;
        console.log('[Seetong-Clean] v3 adspace cleared ' + rawUrl);
        $done({ body: JSON.stringify(json) });
        return;
    }

    $done({});
}

try {
    seetongClean();
} catch (err) {
    console.log('[Seetong-Clean] v3 error: ' + err);
    $done({});
}
