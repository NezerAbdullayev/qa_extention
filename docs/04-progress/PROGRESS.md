# Progress jurnalı

Ən yeni qeyd yuxarıda.

---

## 2026-12-30
**Görülən işlər**
- "Saxlanmışlar" tab-ı çıxarıldı (2.23.0), "Avto-doldurma" → "AvtoTest" (2.23.1)

---

## 2026-12-29
**Görülən işlər**
- F-014 D14: panel içindəki sahələr («Ünvan › Bina») — real formada ("Obyektin Qeydiyyatı", addım 3) yoxlanıldı (2.21.3)
- Tab adı "Avto-doldurma", tab-lar başlığın altında sabit (2.21.4, 2.21.5)
- F-014 D15: dəst qovluqları və yeni görünüş (2.22.0)

**Növbəti addım**
- F-014-ün bütün axınını (⏺ → ▶, 5 addım) real formada yoxlamaq

---

## 2026-12-24
**Görülən işlər**
- F-014 "Doldur" tab-ı istifadəçi qərarı ilə bərpa olundu (2.20.0)
- F-014 D11: ⏺ Yaz — edilənlərin addım-addım yazılması, ayrı URL-li addımlar (2.21.0); ayrı URL-li 5 addımlı test saytında real Chrome-da yoxlanıldı

**Növbəti addım**
- F-014-ü real formada ("Obyektin Qeydiyyatı") yoxlamaq

---

## 2026-12-21
**Görülən işlər**
- F-014 "Doldur" tab-ı istifadəçi qərarı ilə geri qaytarıldı (2.19.0); kod: commit-lər `bf87aa2` … `05321a1`

**Növbəti addım**
- F-013 açıq suallarına (S1–S6) cavab, sonra icra

---

## 2026-12-18
**Görülən işlər**
- F-014 "Doldur" tab-ı — sahə seçmək, hamısını götürmək, dəstlər, generatorlar, doldurma (2.16.0)
- F-014 çox addımlı forma: ⏭ addımlar, növbəti ekranı / səhifəni gözləmək (2.17.0); ⠿ sürükləmə (2.17.1); ⬇ ⬆ Export / Import (2.18.0)
- F-013 Case-lərin avtomatik yoxlanması — spec yazıldı (case seçimi, halların kombinasiyası, halı söndürmək, gözlənilən nəticə)

**Növbəti addım**
- F-014-ü real formada ("Obyektin Qeydiyyatı") yoxlamaq
- F-013 açıq suallarına (S1–S6) cavab, sonra icra

---

## 2026-12-17
**Görülən işlər**
- F-011 ⬇ Export: URL, body və case-lərdəki parol / tokenlər `***` olur (2.12.2)
- F-011 💾: ↺ son saxlanılan vəziyyətə qaytarır (2.14.0)
- F-012 hər tab-ın öz paneli edildi (2.13.0) və istifadəçi qərarı ilə geri qaytarıldı (2.15.0); kod: commit `4f95c0c`

---

## 2026-12-07
**Görülən işlər**
- F-011 Postman: ✈ həmişə görünür, Send və ▶ həmişə aktivdir — Enable / Disable ləğv olundu (2.12.0)
- F-011 Postman: 🔑 Token — tokeni bütün mənbələrdən tapıb bütün sorğulara tətbiq edir, IndexedDB-də daimi saxlayır (2.5.18)
- Panel açılanda Record avtomatik başlayır (2.5.20); 🔑 düyməsi başlığın ortasında (2.5.21)
- F-011 Postman: 📁 qruplar — ＋ Yeni qrup, qrupsuz API-lərdən seçim (2.5.22); qruplar IndexedDB-də daimi (2.5.23); sürükləmə (2.5.24); qrupdakı API-lər daimi (2.5.25); qrup silmə təsdiqlə (2.5.27); ✈ yaşıl / qırmızı toast (2.5.28); qrupun öz tokeni (2.5.30); 🧩 skriptlər + ▶ ardıcıl işlətmə (2.5.31); ⬇ ⬆ qrup export / import (2.5.32); 📦 modullar (2.6.0); 🗂 case-lər (2.7.0)

**Növbəti addım**
- Postman vəziyyətini `chrome.storage.session`-a yazmaq (service worker dayananda siyahı itməsin)
- F-011-i real layihədə yoxlamaq

---

## 2026-11-06
**Görülən işlər**
- Watch / Unwatch düymələri, İstifadə qaydası, host qoruması (2.5.8 – 2.5.14)
- Hər 3 tab-da qutuların hündürlüyü əl ilə dəyişir (2.5.15)
- F-011 Postman: spec + 4-cü tab (2.5.16)

**Növbəti addım**
- F-011-i real layihədə yoxlamaq (login olan sayt, başqa domendəki API)

---

## 2026-11-05
**Görülən işlər**
- F-009 Redux Action Tracker: spec + qərarlar (R1–R5), 3-cü Redux tab-ı, scope-lar (2.4.19)
- F-010: Record-dan ayrıldı — yalnız öz düyməsi (İzləməyə başla / dayandır) ilə (2.5.6); tab adı State olaraq qaldı (2.5.7)
- F-010 State Watcher: 3-cü tab Redux əvəzinə `data-watch` (state-watcher prototipinin məntiqi), F-009 silindi (2.5.0)

**Növbəti addım**
- F-010-u real React + react-hook-form layihəsində yoxlamaq

---

## 2026-11-04
**Görülən işlər**
- ADR-003: React + TypeScript + Vite + Tailwind CSS
- `extension/` layihə skeleti: manifest (MV3), side panel (kiçilt / bağla), background recorder (Start / Stop, yalnız XHR / Fetch, canlı siyahı), i18n (`_locales/az`), DevTools "Name" qaydası
- F-001: request / response headers (ExtraInfo), payload, response body (≤ 5 MB), IndexedDB + service worker bərpası
- F-008: açılan qutu — URL, method, status, Payload, Response (JSON, max 300px)
- F-008: JSON DevTools Preview kimi açılan ağac (D3); Headers göstərilmir (D4); max 300px (D1)
- Ad dəyişdi: QA Debugger → **API Lens**
- F-008: Headers bölməsi çıxarıldı (D4); ayrı pəncərə rejimi — ikinci monitor üçün (D5)
- F-008: geniş pəncərədə DevTools kimi bölünmüş görünüş (D6); ayrı pəncərədə tək açıq qutu (D7)
- Sessiya #3: F-003 yaddaş qərarları (IndexedDB, unikal ad, mask yalnız export-da, export / import MVP-də)
- F-003: 💾 yadda saxlama, Qeyd / Saxlanmışlar tab-ları, adını dəyiş, sil, JSON export (mask-lı) / import
- Sabit extension ID (`manifest.json` → `key`)
- Saxlanmışlar tab-ında da geniş pəncərədə bölünmüş görünüş (D8)
- Dark mode (default), ☀️ / 🌙 keçid (D9)
- Düzəliş: bütün sətir kliklənir — bölünmüş görünüşdə API-lər arası keçid (D10)
- F-004: müqayisə — 3 rejim, JSON qarşı-qarşıya (sinxron scroll), siyahı hesabatı, fərqli API və JSON olmayan response xəbərdarlığı, ignore siyahısı, massivləri id-yə görə uyğunlaşdırma
- F-004: path parametrləri (`objects/{id}`) "fərqli API" sayılmır — ℹ️ fərqli parametr göstərilir (D11)
- Versiya 2.4.0 təyin edildi; hər dəyişiklikdə son rəqəm +1 (CLAUDE.md)
- F-002: HAR 1.2 export (mask-lı) — v2.4.1
- Qərar: F-001-də console error, redirect zənciri, initiator **yazılmır** — maksimum sadəlik (D12)
- D13: Export / Import silindi (2.4.2) · "Yadda saxla" düyməsinin yeni stili (2.4.3) · Qeyd tab-ında müqayisə (2.4.4) · Saxlanmışlarda "Hamısını sil" (2.4.5)
- D14: Payload / Response kopyala düyməsi (2.4.7)
- D15: ✕ ilə bağlayanda saxlanmamış Qeyd silinir, qeyd dayanır (2.4.8); Chrome-un öz ✕-i və digər bağlama yolları üçün də (2.4.9)
- D16: "— Kiçilt" düyməsi silindi (2.4.10)
- D17: müqayisədə "Nəzərə alma" silindi (yeri boş qalır), A / B blokuna +4px məsafə (2.4.11)

**Növbəti addım**
- MVP-nin real istifadədə yoxlanması (test-plan.md yenilənməsi)
- F-005: mask siyahısının UI-dan idarəsi

**Bloklar**
- —

---

## 2026-11-03
**Görülən işlər**
- Layihə strukturu qurulub (docs, PR şablonu, CONTRIBUTING, .gitignore)
- Biznes sənədlərinin qaralamaları yazılıb
- F-001…F-005 spec qaralamaları
- ADR-001: `chrome.debugger` seçimi
- Sessiya #1, Q1: əsas istifadəçilər təyin olundu (developer FE+BE, QA); müştərilər hələlik yox
- Sessiya #1, Q3: avtomatik göndərmə təxirə salındı — manual göndərmə
- Sessiya #1, Q4: istənilən saytda işləyir; layihə daxilidir (yalnız öz şirkətimiz üçün)
- Sessiya #1, Q5: interfeys dili — Azərbaycan dili, i18n ilə (ADR-002)
- Yeni axın sənədləşdi: F-008 request siyahısı (500px açılan qutular), F-003 API yadda saxlama (6 rəqəmli avtomatik ad), F-004 müqayisə (key / dəyər / key+dəyər + hesabat)
- Sessiya #2, Q1: UI side panel-də (bağla, kiçilt, əl ilə en dəyişmə)
- Sessiya #2, Q6: müqayisə yalnız response body üzrə
- Sessiya #2, Q3: siyahıda ad DevTools "Name" ilə eyni + method, status, müddət; açılan qutu max 500px (Q15)
- Sessiya #2, Q5 + 5a + 5b: açıq qutu JSON formasında — URL → method → Request headers → Response headers → Payload → Response
- Sessiya #2, Q11: yalnız XHR / Fetch request-ləri yazılır
- Sessiya #2, Q14: JSON olmayan response müqayisə olunmur, xəbərdarlıq göstərilir
- Sessiya #2, Q15: açılan qutu məzmuna görə, maksimum 500px
- Sessiya #2, Q12: yeni Start → siyahı silinir, saxlanmışlar qalır
- Sessiya #2, Q13: axtarış / filtr yoxdur
- Sessiya #2, Q5c: açıq qutuda method altında status
- Sessiya #2, Q2: siyahı canlı yenilənir
- Sessiya #2, Q4: bir neçə qutu eyni anda açıq ola bilər
- Sessiya #2, Q7: fərqli API-lər müqayisə oluna bilər, xəbərdarlıq ilə
- Sessiya #2, Q9: müqayisə JSON formasında qarşı-qarşıya (A | B)
- Sessiya #2, Q10: MVP = F-001, F-008, F-003, F-004, F-002, F-005 (hamısı birdən)
- Git repo yaradıldı, commit qaydaları `CLAUDE.md`-də yazıldı
- GitHub remote qoşuldu; GitLab → GitHub keçidi (PR şablonu `.github/`-da)

**Növbəti addım**
- Sessiya #2: F-008 / F-003 / F-004 açıq sualları (13 sual)

**Bloklar**
- —
