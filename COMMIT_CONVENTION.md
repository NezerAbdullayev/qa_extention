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

| Type | Nə vaxt | Versiya artır? (ölçü — §6) |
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
- **Footer:** əlaqəli feature / issue (`Refs: F-011`).
- Commit-lərdə **Claude adı / `Co-Authored-By` sətri yazılmır** — hamısı yalnız müəllifin adından gedir.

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
- Extension-a toxunan hər `feat` / `fix` / `perf` / `refactor` / `style` / `build` commit-i versiyanı artırır.
- Versiya `MAJOR.MINOR.PATCH` (məs. `2.5.33`) — artım **dəyişikliyin ölçüsünə görə** seçilir (2026-12-08-dən):

| Dəyişiklik | Artım | Nümunə | Nə vaxt |
|---|---|---|---|
| **Çox kiçik** | son rəqəm **+1** ("+0.0.1") | `2.5.33 → 2.5.34` | bug fix, mətn / izah dəyişikliyi, rəng / yer / ölçü, kiçik UX düzəlişi, refactor |
| **Orta** | orta rəqəm **+1** ("+0.1"), son rəqəm **0** | `2.5.33 → 2.6.0` | yeni funksiya / düymə / bölmə, mövcud axının nəzərəçarpan dəyişməsi (məs. skriptlər, export / import, qruplar) |
| **Köklü** | birinci rəqəm **+1** ("+1"), qalanlar **0** | `2.5.33 → 3.0.0` | arxitektura / məlumat formatı dəyişir, köhnə saxlanmış məlumat və ya fayllar uyğun gəlmir, UI tam yenidən qurulur |

- Şübhə olanda kiçik pillə seçilir; orta / köklü artım commit-dən əvvəl cavabda qeyd olunur.
- Bir commit-də bir neçə dəyişiklik varsa — **ən böyüyünə** görə artırılır (bir dəfə).
- `docs`, `test`, `chore`, `ci` versiyanı dəyişmir.
- `CHANGELOG.md`-də başlıq: `## [2.5.17] — YYYY-MM-DD`.

---

## 7. Commit-dən əvvəl yoxlama siyahısı

1. `git status` və `git diff`: yalnız lazımi fayllar dəyişib?
2. Extension kodu dəyişibsə: `npx tsc --noEmit` və `npm run build` keçir?
3. Versiya artırılıb — düzgün pillə ilə (çox kiçik +0.0.1 / orta +0.1 / köklü +1)?
4. `CHANGELOG.md` / `PROGRESS.md` yenilənib?
5. Başlıq: ingiliscə, 4–7 söz, əmr forması, nöqtəsiz?
6. Commit-dən sonra: `git push origin develop`.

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
