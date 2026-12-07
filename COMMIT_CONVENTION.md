# Commit mesajı qaydaları

Bu layihədə hər commit [Conventional Commits](https://www.conventionalcommits.org/) formatında yazılır.
Qayda insan üçün də, Claude üçün də eynidir.

---

## 1. Format

```
<type>(<scope>): <açıqlama>

<body — opsional>

<footer — opsional>
```

Yalnız **birinci sətir** (başlıq) mütləqdir.

### Başlıq qaydaları
| Qayda | Düzgün | Səhv |
|---|---|---|
| Dil — **ingiliscə** | `add start button` | `start düyməsi əlavə edildi` |
| Uzunluq — **4–7 söz** | `add start and stop buttons` | `add button` |
| **Əmr forması** | `fix`, `add`, `update` | `fixed`, `added`, `updates` |
| **Kiçik hərflə** başlayır | `add export button` | `Add export button` |
| Sonunda **nöqtə yoxdur** | `add export button` | `add export button.` |
| `type` və `scope` kiçik hərflə | `feat(har):` | `Feat(HAR):` |

---

## 2. Type — nə dəyişib

| Type | Nə vaxt | Versiya +1? |
|---|---|---|
| `feat` | Yeni funksionallıq | ✅ |
| `fix` | Bug düzəlişi | ✅ |
| `perf` | Performans yaxşılaşdırması | ✅ |
| `refactor` | Davranışı dəyişməyən kod dəyişikliyi | ✅ |
| `style` | Görünüş, format, boşluq (məntiq dəyişmir) | ✅ |
| `build` | Build sistemi, asılılıqlar | ✅ |
| `docs` | Yalnız sənəd | ❌ |
| `test` | Test əlavəsi / dəyişikliyi | ❌ |
| `chore` | Konfiqurasiya, alətlər, struktur, lock faylı | ❌ |
| `ci` | CI konfiqurasiyası | ❌ |

---

## 3. Scope — harada dəyişib (opsional)

İstifadə olunan scope-lar:

| Scope | Sahə |
|---|---|
| `recorder` | Qeyd (F-001) |
| `har` | HAR export (F-002) |
| `saved` | Saxlanmışlar (F-003) |
| `compare` | Müqayisə |
| `detail` | Request detalları |
| `watch` / `state` | State Watcher, State tab-ı (F-010) |
| `postman` | Postman tab-ı (F-011) |
| `sidepanel` / `ui` | Panelin ümumi UI-ı |
| `manifest` / `extension` | `manifest.json`, extension ayarları |
| `features` / `business` / `architecture` | Sənəd bölmələri |

Yeni sahə üçün qısa, kiçik hərfli, bir sözlük scope seçin.

---

## 4. Body və footer

- **Body:** *niyə* dəyişdiyini izah edir. Başlıqdan bir boş sətirlə ayrılır. Sadə dəyişiklikdə lazım deyil.
- **Footer:** əlaqəli feature / issue (`Refs: F-011`) və ya birgə müəllif.
- Claude-un etdiyi commit-lərin sonunda bu sətir olur:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  ```

---

## 5. Commit-ləri necə bölmək

- **Bir commit = bir məntiqi dəyişiklik.**
- Spec / sənəd dəyişikliyi kodla eyni vaxtda olsa da, ayrıca `docs` commit-i olur.
- `CHANGELOG.md`, `PROGRESS.md` və versiya artımı həmin dəyişikliyin **öz commit-inə** daxil edilir.
- Bir cavabda / iş sessiyasında bir neçə müstəqil iş varsa → hər biri ayrıca commit, sonda bir push.

Nümunə ardıcıllıq:
```
chore: sync lockfile version with package
docs(postman): make enable gate only sending
feat(postman): always allow adding, gate only send
```

---

## 6. Versiya

- Versiya `extension/public/manifest.json`, `extension/package.json` və `extension/package-lock.json`-da **eyni** olur.
- Extension-a toxunan hər `feat` / `fix` / `perf` / `refactor` / `style` / `build` commit-i **son rəqəmi +1** artırır: `2.5.16 → 2.5.17`.
- `docs`, `test`, `chore`, `ci` versiyanı dəyişmir.
- `CHANGELOG.md`-də başlıq: `## [2.5.17] — YYYY-MM-DD`.

---

## 7. Commit-dən əvvəl yoxlama siyahısı

1. `git status` və `git diff`: yalnız lazımi fayllar dəyişib?
2. Extension kodu dəyişibsə: `npx tsc --noEmit` və `npm run build` keçir?
3. Versiya artırılıb (lazımdırsa)?
4. `CHANGELOG.md` / `PROGRESS.md` yenilənib?
5. Başlıq: ingiliscə, 4–7 söz, əmr forması, nöqtəsiz?
6. Commit-dən sonra: `git push origin main`.

---

## 8. Nümunələr

### ✅ Düzgün
```
feat(recorder): add start and stop buttons
fix(har): handle empty response bodies correctly
style(watch): make unwatch button grey
docs(business): define three primary user groups
chore: initialize project structure and documentation
```

### ❌ Səhv
```
docs: users yeniləndi                                       ← azərbaycanca
feat: add button                                            ← 4 sözdən az
fix: fixed the bug that was causing the har export to fail  ← keçmiş zaman, 7 sözdən çox
Feat(Recorder): Add buttons.                                ← böyük hərf, nöqtə
update stuff                                                ← type yoxdur, qeyri-müəyyən
```
