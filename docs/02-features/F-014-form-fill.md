# F-014 — Formu avtomatik doldurmaq ("Avto-doldurma" tab-ı)

**Status:** 🧪 Test · **Mərhələ:** v0.3 · **Versiya:** 2.16.0

## Niyə
Uzun formaları (məs. "Obyektin Qeydiyyatı" — 5 addım, çoxlu dropdown) hər test üçün əl ilə doldurmaq vaxt aparır və səhvə açıqdır. Sahələri bir dəfə seçib dəyərləri saxlamaq, sonra bir kliklə doldurmaq lazımdır.

## İstifadəçi hekayəsi
> **QA** kimi, **formanın sahələrini seçib test dəyərləri ilə dəst kimi saxlamaq və bir kliklə doldurmaq** istəyirəm ki, **eyni formanı hər dəfə əl ilə doldurmayım**.

## Yeri
Panelin **5-ci tab-ı — "Avto-doldurma"**: Network · Saxlanmışlar · State · Postman · **Avto-doldurma**. Həmişə görünür (State kimi yalnız local səhifədə yox). Brauzerin **aktiv tab-ı** ilə işləyir (Postman-ın Send-i kimi).

## Qaydalar

### D1 — Sahə seçmək (🎯)
- **🎯 Sahə seç** → səhifədə siçanın altındakı sahə mavi çərçivə ilə işıqlanır, başlığı yanında görünür; klik → dəstə əlavə olunur, sahənin yanında nömrə çıxır.
- Seçim zamanı kliklər saytın özünə **çatmır** (dropdown açılmır, düymə basılmır).
- **Esc / Enter** və ya paneldə **✓ Bitir** → seçim bitir. Sahələr **hazırkı dəyərləri ilə** götürülür.
- Eyni sahə ikinci dəfə seçilsə, təkrar əlavə olunmur — dəyəri yenilənir. Başlığı fərqli olan iki sahə səhifədə eyni yerdə olsa da (addımlı formalarda belə olur) **fərqli** sahədir.
- **Düyməyə** klik (məs. «Növbəti») → dəstə **⏭ addım** kimi düşür (D9).

### D2 — Hamısını götür (⤓)
- Formadakı **dolu** bütün sahələr dəyərləri ilə birlikdə götürülür (səhifədəki sıra ilə): **seçilmiş dəstin sonuna** əlavə olunur (eyni sahə — dəyəri yenilənir); dəst yoxdursa yeni dəst yaranır (2.17.0; əvvəl həmişə yeni dəst idi). Təzə dəst üçün əvvəl ＋.
- Parol sahəsi götürülür, amma **gizli** işarələnir: paneldə `•••` görünür, ⬇ Export-a düşmür.
- Bağlı (disabled) və yalnız oxunan mətn sahələri (məs. serverdən gələn VÖEN) götürülmür.

### D3 — Sahə necə tanınır
Hər sahə üçün saxlanılır: **başlıq** (label, `aria-label`, yaxud sahədən əvvəlki ən yaxın mətn — məs. «Obyektin adı»), eyni başlıqlılar arasında sırası, `name`, `id`, `placeholder`, CSS yolu. Doldurarkən bu sıra ilə axtarılır; tapılmayan sahə **⚠ tapılmadı** olur, qalanlar doldurulur.

### D4 — Sahə növləri
| Növ | İşarə | Necə doldurulur |
|---|---|---|
| Mətn / rəqəm / textarea | ✎ | Dəyər yazılır, `input` + `change` göndərilir (React / Angular görür) |
| Tarix | 📅 | Mətn kimi yazılır + Enter; `type=date` sahədə `dd.mm.yyyy` → `yyyy-mm-dd` |
| `<select>` | ▾ | Variant **mətninə** (sonra `value`-suna) görə seçilir |
| Açılan siyahı (Ant Design, MUI, PrimeReact, react-select, `role=combobox`…) | ▾ | Siyahı açılır, variantlar 1.5 s-ə qədər gözlənilir, mətnə görə klik; tapılmasa və axtarış sahəsi varsa — dəyər yazılıb yenə axtarılır |
| Checkbox / radio | ☑ | `true` / `false` — lazım olanda klik |
| Bağlı sahə | — | Toxunulmur (**⊘ bağlıdır**) |

- Sahələr **siyahı sırası ilə** doldurulur.
- **API-dən dolan siyahılar (2.18.1):** doldurma başlayanda səhifənin fetch / XHR sorğuları sayılır. Dropdown açılmazdan əvvəl, açılandan sonra və seçimdən sonra **açıq sorğu qalmayana qədər** gözlənilir (≤ 6–10 s; 15 s-dən köhnə sorğu — long poll — sayılmır). Spinner görünürsə, o da gözlənilir. Asılı dropdown (tip → məkanın növü) əvvəlkinin sorğusu bitəndən sonra açılır. Axtarışlı siyahıda dəyər yazılır, axtarış sorğusu gözlənilir.
- **Ant Design istənilən prefikslə** tanınır (`ConfigProvider prefixCls`: `.ant-select`, `.vis-select` …; tarix — `*-picker-input`). Ant-ın görünməyən (0×0) `role=option` siyahısı nəzərə alınmır.
- **Variant tapılmayanda** sətrin altında siyahının nə göstərdiyi yazılır: *"Gələn variantlar: …"* və ya *"Siyahı boş qaldı"* — yazılış fərqini yüklənməmə ilə qarışdırmamaq üçün.

### D5 — Dəstlər
- Dəst = ad + sahələr (başlıq, növ, dəyər). Bir sayt üçün bir neçə dəst ola bilər («Torpaq · Siyəzən», «Daşınmaz · Bakı»).
- Dəst **sayta (origin)** bağlıdır: yalnız həmin saytın səhifəsində görünür.
- ＋ yeni dəst, ad dəyişmək, ⧉ kopyalamaq, 🗑 silmək (təsdiqlə). Dəyər, sahə silmə (✕), sıra (**⠿ sürükləmə** və ya ↑, 2.17.1) — dərhal yadda qalır.
- Dəstlər daimi saxlanılır (IndexedDB `settings` → `fillSets`), panel / brauzer bağlananda itmir.

### D6 — Generatorlar
Dəyərin içində, hər doldurmada yenidən hesablanır:
| Yazı | Nəticə |
|---|---|
| `{{random.number:4}}` | 4 rəqəmli təsadüfi ədəd (`4821`) |
| `{{random.voen}}` | 10 rəqəm |
| `{{random.text:6}}` | 6 hərf |
| `{{random.pick:Bakı\|Gəncə}}` | siyahıdan biri |
| `{{today}}` / `{{today:+3}}` | bugün / 3 gün sonra (`dd.mm.yyyy`) |
Məs. `Test obyekti {{random.number:3}}`. Tanınmayan `{{…}}` olduğu kimi qalır.

### D7 — Nəticə
`✓ 4 / 4 dolduruldu · 1.2 s`; hər sətirdə ✓ və ya səbəb (⚠ tapılmadı, ⊘ bağlıdır, ⚠ variant tapılmadı). Başlığa klik → sahə səhifədə göstərilir (scroll + işıqlanma).

### D8 — Təhlükəsizlik
- Extension formu özü göndərmir: yalnız dəstdəki **⏭ addım** düymələrini basır — istifadəçinin seçdiyi (D9) və ya ⏺ yazarkən özünün basdığı (D11). «Qeydiyyata al» kimi son düymə dəstə əlavə olunmamalıdır — izahda yazılır.
- Skript saytın səhifəsində DevTools konsolu kimi işləyir (Postman / Watch ilə eyni `chrome.debugger` yolu, yeni icazə yoxdur); qısa müddət "debugging" zolağı görünə bilər.

### D10 — ⬇ Export / ⬆ Import (2.18.0)
- Dəst sətrində **⬇** seçilmiş dəsti `<ad>_<tarix>.apilens-fill.json` faylı kimi yükləyir; **⬆** fayldakı dəstləri **açıq olan sayta** əlavə edir (həmkarın hostu fərqli ola bilər — məs. test / localhost).
- Faylda: dəstin adı, harada yaradıldığı (məlumat üçün), hər sahənin başlığı, növü, dəyəri (generatorlar olduğu kimi), axtarış əlamətləri, ⏭ addımlar.
- **Parollar fayla düşmür:** `type=password` sahə və başlığı parol / şifrə / token / secret / PIN / CVV olan sahələrin dəyəri boş yazılır; toast neçəsinin boş qoyulduğunu deyir.
- Ad təkrarlananda «Ad (2)»; səhv fayl → qırmızı toast, heç nə əlavə olunmur; səhv sahələr atılır, fayl yox.

### D9 — Çox addımlı forma (2.17.0)
- Dəstdə sahələrin arasında **⏭ addım** ola bilər: 🎯 rejimində düyməyə klik (sayt klikə reaksiya vermir) → `kind: 'click'`, başlığı düymənin mətni. Eyni adlı düymə hər addımda ayrıca addımdır (birləşmir).
- Yazma axını: addım 1-i doldurun → ⤓ → 🎯 «Növbəti» → Esc → özünüz «Növbəti» basın → addım 2-ni doldurun → ⤓ → …
- **▶ Doldur:** sahələr → düyməni basır → səhifə **sakitləşənə qədər** gözləyir (DOM 400 ms dəyişmir, ≤ 6 s) → növbəti addımın sahələri (görünənə qədər ≤ 4 s gözlənilir) → …
- Addım **yeni səhifə yükləyirsə** (adi keçid, SPA deyil) — yüklənmə gözlənilir (≤ 10 s), qalan sahələr yeni səhifədə doldurulur.
- Düymə tapılmırsa / bağlıdırsa → ⚠ / ⊘, növbəti sahələr yenə cəhd olunur.

### D11 — ⏺ Yaz (2.21.0)
- **⏺ Yaz** → istifadəçi saytda adi qaydada işləyir → **⏹ Bitir və saxla** → edilənlər yeni dəst olur («Yazı 24.12 10:30»). Panel yazılan addımları canlı göstərir.
- Yazılır: mətn / tarix / siyahı / checkbox dəyərləri (sahədən çıxanda son dəyər), düymə, link, `role=tab`, menyu bəndi və "əl" kursorlu elementlər (kart, sətir). Yalnız istifadəçinin özünün hərəkətləri (`isTrusted`).
- **Hər addımın URL-i ayrı ola bilər:** yazma eyni brauzer tab-ında həm SPA keçidində, həm tam yüklənmədə davam edir. Hər addımın URL-i saxlanılır (📄 sətri).
- **▶ Doldur** yazılmış dəstdə: başlanğıc URL-də deyilsə, ora keçir. Növbəti addımın URL-i fərqlidirsə, düymədən sonra URL-in **dəyişməsi** gözlənilir (URL-in özü yoxlanılmır — içində qeydin nömrəsi ola bilər): açıq API sorğusu olduqca ≤ 20 s, sorğu yoxdursa 5 s. Dəyişməsə → ✗ «növbəti səhifə açılmadı», orada dayanır.
- **Parol yazılmır:** sətir boş yaranır; istifadəçi özü yazmasa, ▶ həmin sahəni keçir.
- Tab / panel bağlansa və ya "debugging" zolağında Cancel basılsa, o vaxta qədər yazılan saxlanılır.
- Son «Göndər» düyməsi basılsa, o da yazılır və hər ▶-da **real basılır** — panel yazma zamanı xəbərdarlıq edir.
- Yazılmır: yeni brauzer tab-ında açılan səhifə, iframe, fayl yükləmə, düyməsiz Enter, brauzerin geri düyməsi / əl ilə yazılan URL.

### D12 — Serverdə axtarışlı siyahı (2.21.1)
- ⏺ variantla birlikdə **axtarışa yazılan mətni** də saxlayır; sətirdə iki sahə olur: 🔍 axtarış → variant. Axtarışda generator da işləyir.
- ▶: siyahını açır → axtarış mətnini yazır → API cavabını gözləyir (≤ 15 s) → variantı mətnə görə seçir.
- Variant boşdursa — ilk nəticə. Variant tapılmayıb, amma tək nəticə var və içində axtarış mətni keçir — o seçilir. Qalan hallarda ⚠.
- Variantı tapılmayan köhnə sətirdə də 🔍 sahəsi çıxır — mətni əl ilə yazmaq olar.
- Adi mətn sahəsinin altında çıxan təkliflər: mətn + təklifə klik ayrıca addımdır; sahə fokusda saxlanılır ki, siyahı bağlanmasın.

### D13 — Hər müraciətin öz nömrəsi (2.21.2)
- URL-dəki nömrələr (`?task-id=…&reg-number=…`, `/application/123/…`, uuid) dəstə bağlı deyil: ▶ onları **açıq olan səhifədən** götürür, dəstdən yalnız addımın yolunu (`…/general-provisions`) və addım parametrini (`step`, `tab`, `page`).
- Yeni müraciətin həmin addımı açıqdırsa — səhifə yenilənmir, elə orada başlayır. Başqa addımı açıqdırsa — həmin müraciətin başlanğıc addımına keçir.
- Açıq səhifədə nömrə yoxdursa (məs. siyahı səhifəsi) — keçid edilmir, xəta göstərilir.
- Yazma müraciət yaradan səhifədən başlayıbsa, başlanğıc URL-də nömrə olmur — ▶ hər dəfə yeni müraciət yaradır və yeni nömrə ilə davam edir.
- Kod: `shared/fillUrl.ts`.

### D14 — Açılan panelin içindəki sahələr (2.21.3)
- «Ünvan» kimi sahə özü `readonly`-dir: klikləyəndə panel açılır və dəyərlər oradakı sahələrə yazılır (Bina, Blok, Mənzil …). Dəstdə hər biri ayrıca sətirdir — «Ünvan › Bina»; paneli açan element `FillField.open`-da saxlanılır.
- **⤓** panel bağlı olsa da oxuyur; hələ heç açılmayıbsa və sahədə dəyər varsa, bir anlıq açıb bağlayır.
- **🎯** «Ünvan»a klik paneli açır, sonra içəridəki sahələr seçilir.
- **▶** paneli açır (kilidlidirsə, açılmasını gözləyir), doldurur və bağlayır. İçində düymə olan panel açıq qalır — növbəti addım o düymə ola bilər.
- Tanınan panellər: Ant Design dropdown-u (istənilən prefikslə, məs. `.vis-dropdown`).
- 2.21.3-dən əvvəl yazılmış dəstlərdə `open` yoxdur — bu sahələr yenidən götürülməlidir.

### D15 — Qovluqlar (2.22.0)
- Bir qovluqda istənilən qədər dəst; qovluq da dəst kimi **sayta bağlıdır**. Qovluq içində qovluq yoxdur.
- Yaratmaq: **📁 Qovluq** → ad + qovluqsuz dəstlərdən seçim. Boş və ya təkrar ad qəbul olunmur.
- Köçürmək: dəsti qovluğun başlığına, başqa dəstin üstünə / altına və ya "Qovluqsuz" hissəsinə sürükləmək; ya da açılmış dəstdə qovluq siyahısı. Qovluqların sırası da sürükləməklə dəyişir.
- Qovluğu silmək içindəki dəstləri də silir (say göstərilir, təsdiq soruşulur).
- Export: qovluğun bütün dəstləri bir faylda (`folder` adı ilə); Import eyni adlı qovluğa əlavə edir, yoxdursa yaradır.
- Saxlanma: `settings` → `fillFolders`, dəstdə `folderId`. Bütün yazmalar növbə ilə gedir (`locked`, `background/fill.ts`).
- UI: `FillLibrary.tsx` (siyahı), `FillFolderDialog.tsx`, `FillTab.tsx` (açılmış dəst, ⏺ görünüşü).

## Mərhələlər
1. **Bu versiya (2.16.0):** D1–D8 — seçmək, hamısını götürmək, mətn / tarix / select / açılan siyahı / checkbox, dəstlər, generatorlar.
2. **2.17.0:** çox addımlı forma (D9) ✅. **2.17.1:** sahələrin sırasını ⠿ ilə sürükləmək ✅. **2.18.0:** dəstlərin ⬇ Export / ⬆ Import-u (D10) ✅.
3. **Kənarda:** iframe içindəki formalar, fayl yükləmə sahəsi.

## Qəbul meyarları
- [x] "Avto-doldurma" 5-ci tab kimi həmişə görünür
- [x] 🎯 ilə sahələr seçilir, səhifə klikə reaksiya vermir, Esc bitirir
- [x] ⤓ dolu sahələri yeni dəst kimi götürür (bağlı və readonly olmadan)
- [x] ▶ Doldur mətn, tarix, select, açılan siyahı, checkbox sahələrini doldurur; React formu dəyəri görür
- [x] Səhifə yeniləndikdən sonra da sahələr başlığa görə tapılır
- [ ] Tapılmayan / bağlı / variantı olmayan sahə səbəbi ilə göstərilir, qalanlar doldurulur
- [x] Generatorlar hər dəfə yeni dəyər verir
- [x] Dəstlər sayta bağlıdır və daimi saxlanılır
- [x] ⏺ ayrı URL-li 5 addımı bir dəst kimi yazır, ▶ eyni sorğuları təkrarlayır (test saytı)
- [ ] Real layihədə ("Obyektin Qeydiyyatı") yoxlanıldı

## Texniki qeydlər
- `public/fill-inject.js` — səhifədə işləyən kod (`window.__apiLensFill`: `pick`, `finish`, `capture`, `fill`, `locate`). Background onu `Runtime.evaluate` ilə yeridir (`background/fill.ts`), recorder / watcher-in debugger sessiyası varsa onu işlədir, yoxdursa qoşulub ayrılır. Seçim davam etdikcə sessiya açıq qalır.
- `shared/fillValues.ts` — generatorlar.
- `sidepanel/FillTab.tsx` — tab-ın UI-ı.
- Tiplər: `FillField`, `FillSet`, `FillResult` (`shared/types.ts`).

- `background/fillRec.ts` — ⏺: `Page.addScriptToEvaluateOnNewDocument` + `Runtime.addBinding` (State Watcher kimi); səhifədə `record()` / `stopRecord()`.

## Açıq suallar
- ❓ Layihədəki formanın UI kitabxanası (Ant Design / MUI / …) — açılan siyahılar real formada yoxlanmalıdır.
