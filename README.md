# Football Tactics

Tabelë taktike profesionale për trajnerët e futbollit, për **Windows** dhe **Android** nga i njëjti kod.

## Versioni 0.6

- **Hapa pa limit në animacion.** Shiriti i hapave lëviz anash kur ka shumë hapa.
- **Vendosja vetëm një herë.** Kur zgjedh një lojtar ose pajisje nga menyja, me prekjen e parë në fushë vendoset dhe zgjidhet. Pastaj e lëviz, e kopjon, e zmadhon ose e fshin nga opsionet e tij.
- **Madhësia e objektit të zgjedhur:** butonat − / + veprojnë vetëm mbi lojtarin ose pajisjen e zgjedhur ("I zgjedhuri"). Kur s'ka asgjë të zgjedhur, veprojnë mbi të gjithë ("Të gjithë").
- **Topi dhe lojtari në sinkron (2D dhe 3D):**
  - Aplikacioni e kupton vetë kush e ka topin, edhe kur topi është vizatuar pak larg këmbës, deri në 3,6 m.
  - Kur i njëjti lojtar e ka topin në fillim dhe në fund të hapit, topi ecën me të (driblim).
  - Kur topi shkon te një lojtar tjetër, lojtari e godet dhe topi niset nga këmba e tij.
- **Vrapimi:** hapat e këmbëve përputhen me shpejtësinë, pa "rrëshqitje".
- **Lojtarë 3D më njerëzorë:** fytyrë e skalitur si një sipërfaqe e vetme (ballë, sy, hundë, mollëza, nofull, mjekër), sy dhe qepalla, flokë me tekstur. Shpatullat janë më të holla.

## Versioni 0.5

- **Zmadhim/zvogëlim i fushës në 2D:**
  - **PC:** rrota e mausit (rreth shigjetës së mausit). Fushën e lëviz kur tërheq barin bosh, me butonin e mesit ose me Alt + tërheqje.
  - **Telefon:** me dy gishta (pinch). Fushën e lëviz kur tërheq me një gisht në hapësirë bosh.
  - Butonat − / 100% / + janë poshtë djathtas në fushë.
- **Madhësia e lojtarëve në 2D:** butonat − / + pranë ikonës së lojtarit, nga 50% deri në 250%.
- **Lojtarë 3D si njerëz:** trupi është një sipërfaqe e vetme që përkulet butë në gjunjë, ije, shpatulla dhe bërryla (skinning), jo copa të veçanta. U rregullua edhe hijëzimi që i bënte të dukeshin si robotë.
- **Topi në 3D shkon nga këmba në këmbë:**
  - Para pasimit, lojtari kthehet nga shoku, merr hov dhe e godet.
  - Topi largohet nga këmba në momentin e goditjes dhe ngadalëson.
  - Topi mbërrin te këmbët e marrësit, edhe kur ai po vrapon.
  - Gjatë driblimit, topi qëndron para këmbëve me prekje të vogla.

## Versioni 0.4

- **Pajisjet pa sfond jeshil** dhe **20 pajisje të reja**:
  - kon i madh, vijë gome, kryq, mini-pengesë 15 cm
  - portëza me shtylla, me kone dhe me hark
  - porta 5x2 m dhe futsalli
  - mur pasimesh, rebounder i rrumbullakët
  - **Fitnes:** parashutë, elastik, sajë, kuti kërcimi, jastëk ekuilibri, litar
  - **Organizimi:** bibs, stol, tabelë trajneri, ujë, shirit kufizues, çantë mjekësore
- **Lëvizje reale:**
  - Gjatë animacionit nuk dalin më vijat/shigjetat dhe gjurmët. Mund t'i ndezësh përsëri te Efektet ose Cilësimet.
  - Lojtarët ecin në kurba të buta, pa zigzag. Nisen me përshpejtim, vazhdojnë pa ndalur mes hapave dhe ngadalësojnë kur ndalojnë.
- **Lojtarë 3D më realë:** trup me përmasa të vërteta, këmbë dhe krahë pa nyje të dukshme, këpucë futbolli, fytyrë, flokë të ndryshëm. Lëvizje vrapimi me rrotullim të trupit. Lojtarët që qëndrojnë shohin topin, dhe portieri është në gatishmëri. Kamera 3D fokusohet te zona e ushtrimit.
- **Android:** rrëshqitja e gishtit bën scroll te Pajisjet dhe Ekipet. Për të kapur një pajisje ose lojtar, mbaje gishtin pak (rreth 0,3 sekonda), pastaj tërhiqe në fushë. Me një prekje të shkurtër e zgjedh, pastaj prek fushën.

## Versioni 0.3

- **Panel më i gjerë:** fusha ka më pak bar jashtë vijave, dhe hapësira e fituar i shkon panelit të mjeteve dhe ekipeve.
- **Pajisjet në një listë të vetme:** shfleton me scroll. Butonat lart të çojnë te kategoria. Topat janë vetëm futbolli, në 7 modele: klasik, modern, me yje, retro, stërvitje, me ngjyrë, nr. 4.
- **Efektet:** lidhjet mes shokëve, gjurma, theksimi me prozhektor dhe zonat Voronoi. Ka edhe kyçje të objekteve dhe tekst që rrotullohet.
- **3D e re:**
  - Lojtarët janë me nyje (gjunjë, bërryla, kokë me flokë). Kur vrapojnë, anohen përpara. Kur pasojnë, godasin topin me këmbë. Portieri qëndron në pozicion gatishmërie.
  - Topi është top futbolli i vërtetë dhe rrotullohet rreth qendrës së vet. Pasimet e gjata fluturojnë në hark.
  - Kamera ka rrjetë me 9 kënde dhe pamje taktike. Me klik dyfish mbi një lojtar, kamera e ndjek.
  - Numrat dhe emrat ndizen e fiken veç për secilin ekip. Ka shkallë të lojtarëve dhe efektet në 3D.
  - Te Cilësimet 3D zgjedh modelin (burrë, grua, fëmijë), ngjyrat e lëkurës, portierin dhe cilësinë. Ka edhe një dritare ndihme, dhe me shigjetat e tastierës lëviz kamerën.
- **Biblioteka: 93 shabllone.**
  - 15 goditje standarde: kornera të shkurtër, në shtyllën e parë dhe të dytë, mbrojtje njeri më njeri, gjuajtje të lira, penallti, hedhje anësore, fillimi i lojës, goditje nga porta.
  - 14 animacione: overlap, underlap, lojtari i tretë, ndryshimi i krahut, kundër-presing, blloku i ulët, presing, pasim në thellësi, ndërtim 3+1, sulm i shpejtë, një-dy.
  - 8 formacione.
  - Kategoritë e reja Ngrohje, Posedim dhe Mbrojtje.
  - Mosha e re **U-16**.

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
git tag v0.6.0 && git push origin v0.6.0
```

Kjo krijon një **Release** me `.exe` dhe `.apk`.
