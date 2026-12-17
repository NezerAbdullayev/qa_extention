# F-001 — Network Recorder

**Status:** 🧪 Test · **Mərhələ:** MVP · **Tələblər:** FR-01, FR-02, FR-03

## Niyə
QA və developer Inspect açmadan problemin baş verdiyi andakı bütün API trafikini yazsın.

## İstifadəçi hekayəsi
> **QA** kimi, **bir düymə ilə qeydi başladıb dayandırmaq** istəyirəm ki, **developer-ə problemi tam data ilə göstərə bilim**.

> **Developer** kimi, **öz mühitimdə request-ləri yazmaq** istəyirəm ki, **payload, response və xətaları rahat yoxlayım**.

## Qəbul meyarları
- [x] Side panel-də Start / Stop düyməsi var
- [ ] Panel açılanda qeyd **avtomatik başlayır** (panelin tab-ı http/https səhifəsidirsə; artıq qeyd gedirsə — pop out / dock — və ya istifadəçi ⏹ Stop basıbsa — panel bağlanana qədər — toxunulmur) (2026-12-07, 2.5.20). 2.5.36: əvvəlki "siyahı boş deyilsə" şərti götürüldü — panel bağlananda silinməmiş köhnə siyahı (service worker yatmışdı / extension reload) avto-qeydi bloklayırdı. 2.6.1: panel açılanda aktiv tab qeyd oluna bilməyən səhifədirsə (`chrome://extensions` — ↻ Reload-dan sonra, yeni tab), qeyd tab dəyişəndə / səhifə yüklənəndə başlayır (panel açıq olduğu müddətdə, ilk uğurlu başlanğıca qədər); əvvəlki paneldə basılmış ⏹ yeni açılışda nəzərə alınmır
- [x] Qeyd zamanı ikon/badge qeydin getdiyini göstərir (məs. qırmızı "REC")
- [x] Yalnız **XHR / Fetch** tipli request-lər yazılır (CDP `Network.requestWillBeSent` → `type` = `XHR` və ya `Fetch`); şəkil, CSS, JS, font, HTML sənəd yazılmır (Sessiya #2, Q11)
- [x] Hər request üçün: URL, method, request headers, payload, status, response headers, response body, timing
- [x] Uğursuz request-lər səbəbi ilə yazılır (net::ERR_*, CORS, blocked, canceled)
- ~~Redirect zənciri saxlanılır~~ — **yox** (2026-11-04, maksimum sadəlik)
- ~~Console error və exception-lar yazılır~~ — **yox** (2026-11-04, maksimum sadəlik)
- [x] Səhifə reload olsa belə artıq yazılmış body-lər itmir
- [x] Qeyd zamanı request sayı canlı artır; Stop-dan sonra yekun say göstərilir

## Texniki qeydlər
- `chrome.debugger.attach({tabId}, "1.3")` → `Network.enable` (`Runtime.enable` yox — console yazılmır)
- Event-lər: `requestWillBeSent(+ExtraInfo)`, `responseReceived(+ExtraInfo)`, `loadingFinished`, `loadingFailed`
- Body: `loadingFinished`-dan dərhal sonra `Network.getResponseBody`
- Böyük payload: `Network.getRequestPostData`
- MV3 service worker yatır → data dərhal IndexedDB / `chrome.storage.session`-a yazılır

## Məhdudiyyətlər
- Start-dan əvvəlki request-lər yazılmır
- Hər tab öz panelindən ayrıca yazılır ([F-012](F-012-panel-per-tab.md), 2.13.0); paneli açılmayan tab yazılmır
- Brauzerdə "debugging this browser" zolağı görünür

## Açıq suallar
- ✅ Yalnız **XHR / Fetch** request-ləri yazılır (Sessiya #2, Q11). Statik resurslar (Document, Script, Stylesheet, Image, Font, Media) yazılmır.
- ✅ **Console error-lar, redirect zənciri, initiator yazılmır** (2026-11-04). İstifadəçi qərarı: **maksimum sadəlik**. Redirect zamanı yalnız son addım saxlanılır.
