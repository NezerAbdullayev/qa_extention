# F-012 — Hər tab-ın öz paneli

**Status:** 🧪 Test · **Mərhələ:** MVP · **Tələblər:** FR-01

## Niyə
Əvvəl panel bütün tab-lar üçün bir idi və eyni anda yalnız bir tab yazılırdı. İndi Inspect (DevTools) kimi: panel hansı tab-da açılıbsa, yalnız ona aiddir.

## İstifadəçi hekayəsi
> **QA** kimi, **bir neçə səhifəni eyni anda, bir-birinə qarışmadan yazmaq** istəyirəm ki, **nəticələri ayrı-ayrı yoxlayım**.

## Qaydalar
| | Hər tab üçün ayrı | Bütün tab-lar üçün ortaq |
|---|---|---|
| Network | Qeyd, Start / Stop, siyahı, Təmizlə, HAR | — |
| State | Watch / Unwatch, dəyərlər | — |
| Saxlanmışlar | — | Hamısı |
| Postman | **Qrupsuz** sorğular | Qruplar, modullar, içindəki API-lər, vars, ▶ nəticəsi, 🔑 token |

- **İkon** yalnız həmin tab-ın panelini açır, ikinci klik bağlayır. Panel ayrı pəncərədədirsə (⧉), ikon onu önə gətirir.
- **Tab dəyişəndə** panel gizlənir, amma bağlanmır: qeyd davam edir, data qalır. Səhifə yenilənəndə / başqa səhifəyə keçəndə də panel qalır.
- **Panel bağlananda** (D15) yalnız həmin tab-ın qeydi dayanır və saxlanmamış siyahısı silinir. **Tab bağlananda** onun paneli, ⧉ pəncərəsi və siyahısı da gedir.
- **⧉ / ⇥** — hər tab-ın öz ayrı pəncərəsi ola bilər; pəncərənin başlığında saytın adı yazılır. ⇥ həmin tab-a keçib paneli orada açır. Yadda qalan yer ekrandan kənardadırsa, pəncərə standart yerdə açılır; açıla bilmirsə, köhnə panel bağlanmır.
- **Send, ▶, 🔑** aktiv tab-dan yox, **panelin öz tab-ından** işləyir.
- Qrupdakı API başqa tab-ın panelində dəyişdirilirsə, açıq forma yeni dəyəri özü göstərir (köhnəsi üstünə yazılmır).
- API qrupdan çıxarılanda onu çıxaran panelin "Qrupsuz" siyahısında qalır.

## Qəbul meyarları
- [x] İki tab-da iki panel, eyni anda iki ayrı qeyd
- [x] Stop / Təmizlə / panelin bağlanması digər tab-a təsir etmir
- [x] Tab dəyişəndə, səhifə yenilənəndə, ⧉ / ⇥ zamanı data itmir
- [x] Tab bağlananda pəncərəsi və siyahısı silinir
- [x] Service worker yenidən başlayanda qeyd və ⏹ vəziyyəti qalır
- [ ] Real layihədə yoxlanıldı

## Texniki qeydlər
- `background/sessions.ts` — `TabSession`: tab-ın qeydi, siyahısı, watcher-i, panelləri. Bayraqlar `chrome.storage.session`-da (`tab:<id>`), request-lər IndexedDB-də `<tabId>:<requestId>` id ilə.
- `chrome.action.onClicked` → `sidePanel.setOptions({ tabId, path })` + `sidePanel.open({ tabId })`. Manifest-də `side_panel.default_path` yoxdur — olsa, panel bütün tab-larda görünərdi.
- `sidepanel/panelTab.ts` — panel tab-ını URL-dən bilir (`?tab=…&mode=side|window`); bütün mesajlar `send()` ilə `tabId` daşıyır.
- Panel portu `fresh` / `again` ilə açılır: service worker-in yenidən başlaması yeni açılış sayılmır.

## Məhdudiyyətlər
- Chrome-un "debugging this browser" zolağı bütün tab-larda görünür.
- Extension ↻ Reload olunanda bütün panellər bağlanır.

## Açıq suallar
- ❓ Yoxdur
