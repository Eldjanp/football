# Football Tactics

Tabelë taktike profesionale për trajnerët e futbollit, për **Windows** dhe **Android** nga i njëjti kod.

## Versioni 0.2

**Tabela taktike**
- Mjetet janë lart, nën emrin e programit: Zgjidh, Shigjeta, Zona, Tekst, Gomë, Zhbëj/Ribëj, Pastro.
- Poshtë tyre del shiriti i nën-opsioneve të mjetit ose të objektit të zgjedhur. Për pajisjet ka rrotullim, pasqyrim ⇋/⇅, madhësi, ngjyrë, dyfishim dhe fshirje.
- Fusha mund të jetë horizontale, vertikale ose automatike (sipas ekranit). Madhësitë: 11v11, 9v9, 7v7, 5v5, 4v4, 3v3. Ka 9 lloje vijash dhe 4 kamera.
- Me fushë vertikale në ekran të gjerë, paneli ndahet majtas (Ekipet, Pajisjet) dhe djathtas (Vetitë, Shënime).
- **37 lloje pajisjesh** në 7 kategori, me ngjyra të ndryshme. Mund të vendosësh sa të duash nga secila.
  - **Topa:** klasik, me ngjyrë, i vogël, futsall, medicinal, tenisi, thes topash.
  - **Kone dhe markera:** kon i lartë, kon i vogël, kon kapelë, disk, piramidë, kupolë, pikë e sheshtë.
  - **Shtylla dhe flamuj:** shtyllë me flamur, shtyllë slalomi, flamur këndi.
  - **Pengesa:** e ulët, mesatare, e lartë, hark shpejtësie.
  - **Porta:** e madhe, e vogël, pop-up, me shenja.
  - **Stërvitje:** shkallë 4 m dhe 2 m, rrathë, manekinë (1, mur me 3 ose 5), shkop, rebounder.
  - **Persona:** trajner, joker, gjyqtar.
- **Ndryshimi direkt në objekt:** tërhiq për ta lëvizur. Doreza ↻ e rrotullon 360°, katrori në cep e zmadhon/zvogëlon, ✕ e fshin. Edhe tasti Delete e fshin. Rrota e mausit ndryshon madhësinë (me Shift rrotullon), dhe R / + / − bëjnë të njëjtën gjë nga tastiera.
- **Ekipet:** 25 lojtarë si fillim dhe mund të shtosh të tjerë. Uniforma e plotë ka fanellë, pantallona, çorape dhe portierin. Çdo lojtar mund të ketë ngjyrë të vetën, dhe ajo përdoret edhe në 3D.

**Animacion dhe 3D**
- Animacion deri në 5 hapa, me Ghost Trail dhe gjenerim automatik nga shigjetat.
- **Pamja 3D** ka stadium (ose fushë stërvitjeje për fusha të vogla) dhe lojtarë me uniformat e ekipit që vrapojnë gjatë animacionit. Pajisjet janë në 3D, dhe pasimet e gjata fluturojnë në ajër.
- Kamera: TV, Taktike, Nga lart, Pas portës, Porta tjetër, Këndi. Mund të bësh foto (PNG) dhe të regjistrosh video 3D.

**Eksport**
- Imazh: PNG, JPG ose WEBP, në HD, Full HD+ ose 4K, dhe në formatet Instagram 1:1, 4:5 dhe Story 9:16.
- Video: MP4, WEBM ose GIF.
- Dokument: **PDF ose Word (.docx)**, në 5 modele, me stemën e klubit.
- Ndarje me kod.

**Biblioteka:** 47 shabllone. Prej tyre, **40 janë për akademinë U-5, U-7, U-9, U-11, U-13, U-15, U-17 dhe U-19** (5 për secilën moshë, me fushën e duhur 3v3–11v11). Ka edhe bibliotekën tënde personale.

**Stërvitja**
- **Seancat:** blloqe me minuta dhe orë fillimi, të lidhura me skemat. **Lista e pajisjeve krijohet automatikisht** (sasia, lloji, ngjyra, bibs). Eksportohen në PDF ose Word.
- **Mikrocikli MD-4 → MD+1:** "Plotëso automatikisht" vendos fokusin, intensitetin dhe minutat, dhe "Krijo seancat e javës" krijon seancat. Grafiku tregon ngarkesën e çdo dite.
- **Pjesëmarrja:** prezent, vonesë, mungon ose i dëmtuar, plus gatishmëria 1–5. Përqindja llogaritet vetë.

**Lojtarët:** lista me numër, emër, pozicion, rol, këmbë, vit, status dhe ngjyrë fanelle. Eksportohet në PDF ose Word.

**Matchday Pack:** formacioni nga lista (me "Plotëso nga lista"), rezervat, kapiteni, goditjet standarde, analiza e kundërshtarit, plani i lojës dhe skema taktike. Del si një dokument i vetëm PDF ose Word.

**Telefon / tablet:** mjetet janë lart, paneli i animacionit dhe butonat e paneleve poshtë, dhe fusha zë mesin. Lapsi (S Pen etj.) mbështetet, dhe dora që prek ekranin gjatë vizatimit injorohet. Te Cilësimet ka opsionin "Vizato vetëm me laps".

## Ndërtimi

```bash
npm ci
npm run dev          # në shfletues: http://localhost:5173
npm run electron     # programi desktop
npm run dist:win     # instaluesi .exe (në Windows)
npm run android:apk  # .apk (kërkon Android SDK + JDK 21)
```

Çdo `push` në `main` ndërton në **Actions** instaluesin për Windows dhe APK-në për Android. Për një version me faqe shkarkimi:

```bash
git tag v0.2.0 && git push origin v0.2.0
```

Kjo krijon një **Release** me `.exe` dhe `.apk`.
