# SmartTranscribe — Kayıtları Düzenleme (Renk, Etiket, Not) Tasarım Dokümanı

Tarih: 2026-10-29
Durum: Onaylandı (2026-10-29)

## 1. Amaç ve neden

Kullanıcının kayıtlarının bir kısmı önemli, bir kısmında yapılacak işler var ("yaptıklarım / yapmadıklarım"). Bir kısmı da belli bir kişiyle ilgili ("Ünal Bey'in ses kayıtları"). Bugün geçmiş listesi hepsini aynı gösteriyor; kullanıcı neyin önemli, neyin bekleyen iş olduğunu ve hangi kaydın kime ait olduğunu listeden göremiyor, hatırlamak zorunda.

Eklenen şey iki ayrı eksen ve bir not:

- **Renk** = önem/durum ("Önemli", "Yapılacak", "Yapıldı"). Bir kayda en fazla bir renk verilir. Kullanıcı rengin adını ve tonunu kendisi belirler. Listede satırın **sol çizgisi** olarak görünür; satırın kendisi boyanmaz.
- **Etiket** = kaydın kime/neye ait olduğu ("Ünal Bey", "Sözleşme"). Bir kayda birden fazla etiket verilebilir. Rengi yoktur (gri), yalnızca adı vardır.
- **Not** = kayıt hakkında serbest metin.

Renk ve etiket birbirinden bağımsızdır: Ünal Bey etiketli bir kayıt önemli de olabilir, önemsiz de. Filtrede ikisi birlikte kullanılır ("Ünal Bey'in önemlileri").

**Başarı:** Kullanıcı listeye bakınca neyin önemli/bekleyen olduğunu bir bakışta görür; "Önemli", "Ünal Bey" ya da "Ünal Bey'in önemlileri" diyerek listeyi daraltır; beş kaydı seçip tek hamlede renk ya da etiket verir; "yaptım" demek için kaydı açmak zorunda kalmaz.

## 2. Hedefler, hedef olmayanlar, anti-hedefler

**Hedefler**
- Kullanıcının tanımladığı renkler (ad + ton) ve etiketler (ad); bunları yönetmek için bir yer.
- Kayda renk, etiket ve not verme/değiştirme: detay sayfasında; renk ve etiket ayrıca listede. Not listede yalnızca okunur, yazmak/düzenlemek için kayıt açılır.
- Listede filtre (renk, etiket, birlikte), metin araması (kayıt adı + not), sıralama.
- Çoklu seçim ve toplu renk verme / etiket ekleme-çıkarma / silme.
- Satırdaki çizgiye tıklayıp tek tıkla renk değiştirme.
- Toplu ve hızlı değişikliklerde "Geri al".
- Hepsi klavye ile ve ekran okuyucuyla kullanılabilir (WCAG AA, AXE temiz).

**Hedef olmayanlar**
- Etiketlere renk vermek (renk yalnızca önemi/durumu anlatır; iki anlam karışmasın).
- Bir kayda birden fazla renk vermek.
- İç içe etiketler, etiket birleştirme, bitiş tarihi/hatırlatıcı, zengin metin (kalın, liste vb.) not.
- Renk, etiket ve notu TXT/SRT/Word çıktısına koymak. Bunlar kullanıcının kişisel çalışma notları, çıktıya girmez.
- Çok kullanıcılı yapı. Uygulama tek kullanıcılı ve yalnızca localhost'ta (ana tasarımla aynı).

**Anti-hedefler (teknik olarak çalışsa bile başarısızlık sayılır)**
- Bir rengi ya da etiketi silmenin kayıtları silmesi, ya da bozuk/asılı kalmış (artık olmayan renge veya etikete işaret eden) görünüm bırakması.
- Kayıt işlenirken (kuyruk, dönüştürme, döküm) ya da yeniden denenirken (retry) kullanıcının verdiği renk/etiket/notun kaybolması. Bugün arka plan işçisi `meta.json`'u kendi kopyasından yeniden yazdığı için bu gerçek bir risk (bkz. 5.1).
- Rengin tek başına bilgi taşıması: renk körü bir kullanıcı kırmızı ile yeşili ayırt edemese bile hangi rengin ne olduğunu okuyabilmeli.
- Notların ya da etiketlerin git'e girmesi veya localhost dışına çıkması. Bunlar kişisel görüşmeler hakkında. (Veri klasörü zaten `.gitignore`'da: `data/`.)

## 3. Kısıtlar

- **Depolama:** Veritabanı yok. Her döküm `{root}/transcripts/{id:N}/` klasöründe. Yazma işlemi "geçici dosyaya yaz, sonra yeniden adlandır" ve Windows dosya kilidi için tekrar deneme ile yapılıyor (`TranscriptStore.WriteTextAsync` / `WithFileRetryAsync`). Yeni dosyalar aynı yolu kullanmalı.
- **Arka plan işçisi:** `TranscriptionPipeline` işin başında `meta.json`'u okuyor, iş boyunca (dakikalarca) kendi kopyasını `SaveMetaAsync` ile geri yazıyor. Kullanıcının o sırada yaptığı değişiklik `meta.json`'da olsaydı ezilirdi.
- **Liste yenileme:** Ana sayfadaki liste, bir iş sürerken 2 saniyede bir yenileniyor (`history-list.ts`). Seçim, filtre ve açık menüler bu yenilemelerden etkilenmemeli.
- **İşlemdeki kayıtlar:** Kuyrukta/dönüştürülürken/dökülürken olan ya da başarısız olan kayıtlara da renk, etiket ve not verilebilir (durumdan bağımsız). Ama silme bu kayıtlar için kapalı (mevcut davranış); toplu silme bunları atlar ve bunu söyler.
- **Yığın:** Angular 22 (standalone, signals, OnPush varsayılan), PrimeNG 22, Tailwind 4, .NET 10 Minimal API, xUnit ve Vitest testleri. `frontend/CLAUDE.md` kuralları geçerli. Özellikle: AXE ve WCAG AA, `@HostBinding` yok, PrimeNG 22'de `styleClass` girdisi **yok** (sınıf vermek için `class` kullan; bu yüzden geçmişte bir boşluk hatası çıktı).
- **Dil:** Arayüz metinleri Türkçe. Arama ve sıralama Türkçe harf kurallarına uymalı (`İ/ı`, `I/i`).

## 4. Kullanıcının verdiği kararlar

- Renkler ve etiketler ayrı eksenler; renk önemi, etiket kimi/neyi gösterir; ikisi filtrede birlikte kullanılır.
- Rengin ve etiketin adını/tonunu girebileceği bir yer olacak. "Önemli / Yapılacak / Yapıldı" örnek olarak hazır gelebilir.
- Satırda: sol çizgi (renk), etiketler, not simgesi (üstüne gelince not görünür).
- Çoklu seçim: birkaç kayıt seçip toplu renk verme ve toplu etiket atama.
- "Best practice ve UX açısından ne gerekiyorsa koy": aşağıdaki bölüm 5 benim kararlarım.

## 5. Benim verdiğim kararlar

Kullanıcı "best practice ne varsa koy" dedi. Hepsi benim kararım; itiraz ederse değişir. Kullanıcının özellikle kontrol etmesi gerekenler bölüm 8'de.

### 5.1 Veri modeli

- **Katalog:** `{root}/organizer.json` içinde `colors: [{ id, name, tone }]` (sıralı liste, sıra = önem sırası; `tone` paletteki ton anahtarıdır, hex değil) ve `tags: [{ id, name }]`. Kimlikler rastgele sabit kimliktir (ad değişince kayıtlar etkilenmez).
- **Kayıt başına:** her döküm klasöründe `organize.json`: `{ colorId: string|null, tagIds: string[], note: string }`. Dosya yoksa "renk yok, etiket yok, not boş" demektir; mevcut kayıtlar için göç gerekmez.
- **Neden `meta.json`'da değil:** işçi onu kendi kopyasından yeniden yazıyor; renk/not orada olsaydı bir kayıt işlenirken ya da retry sırasında ezilirdi. Ayrı dosya, işçi ve retry akışlarına hiç dokunmaz. `organize.json`, retry'de silinen `transcript.json` gibi silinmez.
- **İlk açılış:** `organizer.json` yoksa üç renk hazır gelir: Önemli (kırmızı), Yapılacak (sarı), Yapıldı (yeşil). Kullanıcı bunları değiştirebilir/silebilir; hepsini silerse geri gelmez (dosya artık var).
- **Sınırlar:** renk adı en çok 24, etiket adı 32, not 2000 karakter; en çok 10 renk (palet kadar), 200 etiket. Adlar boşlukları kırpılmış, büyük/küçük harf duyarsız (Türkçe kurallarıyla) benzersiz olmalı. Kopya ad reddedilir ve nedeni söylenir.
- **Ton paleti:** serbest renk seçici yok; 10 hazır ton (kırmızı, turuncu, sarı, limon, yeşil, camgöbeği, mavi, mor, pembe, gri). Her tonun koyu tema üzerinde çizgi olarak ≥ 3:1, yazı olarak AA kontrastı sağladığı doğrulanır. Böylece kullanıcı okunmaz bir ton seçemez. Bir ton aynı anda yalnızca bir renkte kullanılabilir (iki renk aynı görünmesin); kullanılan tonlar palette devre dışı gösterilir. Tonların hex değerleri katalogda değil, uygulamadaki palet tablosunda durur; kontrast sonradan ayarlansa bile kayıtlı renkler bozulmaz.
- **Silme:** renk/etiket silinince katalogdan çıkar ve tüm kayıtlardan kalkar; kayıtlara dokunulmaz. Kullanıcıya silmeden önce "N kayıtta kullanılıyor; kayıtlar silinmez" denir. Hiçbir ekranda artık olmayan renk/etiket görünmez (nasıl sağlanacağı yapana bırakıldı: anında temizlik ya da okurken yok sayma).
- **Dışa aktarma:** TXT/SRT/Word çıktısı değişmez.

### 5.2 Liste

- **Satır:** solda 4 px renk çizgisi (renk yoksa çizgi yok). Etiketler gri küçük rozet. Notu olan kayıtta not simgesi. Satırın alt çizgisindeki mono metne rengin adı da yazılır (küçük noktayla, rengin tonunda): "29.10.2026 12:38 · 00:00:07 · ~$0.0002 · ● Önemli". Böylece renk tek başına bilgi taşımaz (anti-hedef) ve satır sade kalır. Çizginin kendisi ek olarak `title` ve ekran okuyucu metni taşır.
- **Not simgesi:** bir düğmedir; tıklayınca/odaklanınca notun tamamını gösteren küçük bir açılır pencere çıkar, "Düzenle" bağlantısı kaydı açar. (Yalnızca üstüne gelince görünen ipucu klavyede ve dokunmatikte çalışmadığı için yeterli değil.)
- **Tek tıkla renk:** çizgi (sol kenar, tıklama alanı 12 px'e kadar genişler) bir düğmedir; renkleri ve "Rengi kaldır"ı gösteren bir menü açar. Düğme satırın bağlantısının dışında durur, klavyeyle de ulaşılır.
- **Filtre çubuğu (listenin üstünde):**
  - İki satır: **RENK** (renk rozetleri + "Renksiz") ve **ETİKET** (etiket rozetleri + "Etiketsiz"). Her rozette toplam kayıt sayısı yazar; sayısı 0 olanlar soluk. Sayılar tüm kayıtlar üzerindendir, o anki filtreyle daralmaz.
  - **Renkler** arasında seçim "veya"dır (Önemli **veya** Yapılacak; bir kayıtta zaten tek renk olur). "Renksiz" de bu grupta diğer renklerle "veya" ile birleşir.
  - **Etiketler** arasında seçim "ve"dir (Ünal Bey **ve** Sözleşme: ikisine birden sahip kayıtlar; seçtikçe liste daralır). "Etiketsiz" tek başına seçilir: seçilince etiket seçimleri kalkar, bir etiket seçilince "Etiketsiz" kalkar.
  - Renk grubu ile etiket grubu arası da "ve"dir (renk koşulu **ve** etiket koşulu). Hiçbir şey seçili değilse hepsi gelir.
  - "Renkleri ve etiketleri yönet" bağlantısı filtre çubuğunun sağında.
  - Seçili filtre varken "N kayıttan M'si gösteriliyor" ve "Filtreleri temizle" görünür. Sonuç boşsa "Bu filtreyle kayıt yok" + temizle düğmesi.
  - Filtre, arama ve sıralama adres çubuğuna (`?renk=…&etiket=…&q=…&sira=…`) yazılır; sayfa yenilenince, geri dönülünce korunur, bağlantı paylaşılabilir.
- **Arama:** kayıt adı ve not içinde, Türkçe harf kurallarıyla (`toLocaleLowerCase('tr')`), kısa gecikmeyle. Filtrelerle birlikte çalışır.
- **Sıralama:** "Yeniden eskiye" (varsayılan, bugünkü davranış), "Eskiden yeniye", "Renge göre" (rengin katalogdaki sırası; renksizler en sonda, kendi içinde yeniden eskiye), "İsme göre".

### 5.3 Çoklu seçim ve toplu işlemler

- Her satırın solunda seçme kutusu: fareyle üstüne gelince ya da odaklanınca görünür, en az bir kayıt seçiliyken hepsinde görünür. Başlıkta "tümünü seç" kutusu üç durumludur (hiçbiri / bazıları / hepsi) ve **süzülmüş** listeyi seçer, gizli kayıtları değil. Shift+tık aralık seçer. `Esc` seçimi bırakır.
- Seçim kayıt kimliğine bağlıdır; 2 saniyelik yenilemeler, filtre/sıralama değişikliği seçimi bozmaz. Listeden kaybolan (silinen) kimlikler seçimden düşer. Seçili olup filtre yüzünden gizli kalan kayıt varsa çubuk "3 seçili (1'i gizli)" der; gizli kayıtlar işleme dahil olur ve bu açıkça yazılır.
- **İşlem çubuğu** ekranın altına yapışır (uzun listede de erişilir): "N kayıt seçili · Renk ▾ · Etiket ▾ · Sil · Seçimi bırak".
  - **Renk ▾:** renkler ve "Rengi kaldır". Seçilen renk tüm seçililere verilir.
  - **Etiket ▾:** arama kutulu liste, her etiket **üç durumlu** onay kutusu (işaretli = seçililerin hepsinde var, yarım = bazısında var, boş = hiçbirinde yok). Tıklamak hepsine ekler, tekrar tıklamak hepsinden çıkarır. Ayrı bir "Etiket çıkar" düğmesi yoktur (Gmail'deki gibi). Listede olmayan bir ad yazılırsa "‘…’ etiketini oluştur ve ekle" satırı çıkar.
  - **Sil:** onay penceresi ("N kayıt ve ses dosyaları kalıcı silinecek"); işlemdeki kayıtlar atlanır ve "2 kayıt işlendiği için silinmedi" denir.
- Renk/etiket işlemleri seçimi korur (arka arkaya birkaç işlem yapılabilsin diye); silme seçimi temizler.
- **Geri al:** renk/etiket toplu işleminden ve tek tıkla renk değişikliğinden sonra ~8 saniye "N kayıtta renk ‘Yapıldı’ oldu · Geri al" bildirimi çıkar. Geri al, o kayıtların önceki değerlerini yeniden gönderir.
- Toplu işlem tek istektir (kayıt başına istek değil). Kısmi hata olursa hangi kayıtların uygulanmadığı kullanıcıya söylenir; işlem tekrarlanabilir (idempotent).

### 5.4 Detay sayfası

- Başlık altında kısa bir "Düzenleme" bölümü: **Renk** (renk seçici, "Yok" dahil), **Etiketler** (çoklu seçim, yazıp oluşturma dahil), **Not** (çok satırlı alan).
- Not, değişiklikten ~800 ms sonra otomatik kaydolur; kaydetme durumu ("Kaydediliyor… / Kaydedildi / Kaydedilemedi, tekrar denenecek") dökümdeki kaydetme göstergesiyle aynı dilde gösterilir. Sayfadan çıkarken ve sekme kapanırken bekleyen değişiklik kaydedilir/uyarılır (dökümdeki mevcut `beforeunload` ve "leave/export" davranışıyla aynı).
- Renk, etiket ve not kaydı **döküm kaydından bağımsızdır**: döküm yeniden oluşturulurken (409) bile kaydedilebilir. Döküm düzenleme akışına (`PUT …/document`) karıştırılmaz.
- Dışa aktar (İndir) düğmeleri değişmez.

### 5.5 Yönetim penceresi ("Renkleri ve etiketleri yönet")

- Filtre çubuğundan ve renk/etiket seçicilerinin altından açılır. İki bölüm: **Renkler** ve **Etiketler**.
- Renkler: ad alanı, 10 tonluk palet, sıralama (yukarı/aşağı düğmeleri; sürükleme isteğe bağlı), silme. "+ Yeni renk".
- Etiketler: ad alanı (satır içinde yeniden adlandırma), her etiketin yanında kaç kayıtta kullanıldığı, silme. "+ Yeni etiket".
- Kaydet düğmesi yok: her değişiklik anında kaydolur (hata olursa satırda gösterilir). Silme onaylıdır ve kullanım sayısını söyler.

### 5.6 Erişilebilirlik

- Çizgi ve rozetler dekoratiftir; renk adı her zaman metin olarak da vardır (bkz. 5.2).
- Tüm menüler/açılır pencereler klavyeyle açılır-kapanır, odak yönetimi doğrudur (PrimeNG bileşenleri kullanılırsa onların ARIA'sı bozulmaz). Toplu işlem sonuçları `aria-live` ile duyurulur ("3 kayıtta renk Yapıldı oldu").
- Seçme kutuları ve düğmeler etiketlidir ("Ünal Bey 01 kaydını seç").

## 6. Yapana bırakılanlar

- Uç nokta adları ve şekilleri (renk/etiket kataloğu için CRUD, toplu işlem için tek uç nokta, kayıt özetine `colorId`, `tagIds`, `note` eklenmesi; liste uç noktasının her klasörde ikinci bir dosyayı da okuması).
- Kimlik biçimi, `organizer.json` için kilit/atomik yazma ayrıntıları (mevcut `TranscriptStore` kalıbı ile), silme sırasında temizliğin zamanı (anında / tembel).
- Bileşen ayrımı, PrimeNG bileşen seçimi (Popover, MultiSelect, Dialog vb.), gecikme süreleri, 10 tonun tam hex değerleri (kontrast kuralını sağlamak şartıyla).
- Test planı: mevcut kalıpları izle (backend xUnit + `ApiFactory`, frontend Vitest). En az şunlar test edilmeli: işçi bir kaydı işlerken verilen rengin/notun silinmemesi; retry sonrası kalmaları; renk silinince kayıtların silinmemesi; filtre mantığı (renklerde "veya", etiketlerde "ve", gruplar arası "ve", "Renksiz/Etiketsiz"); toplu işlemin kısmi hatası; seçimin 2 saniyelik yenilemede korunması; Türkçe `İ/ı` ile arama.

## 7. Ekran taslakları

Beyin fırtınası sırasında tarayıcıda gösterilen taslaklar (repoya girmedi, geçicidir): iki eksenli filtre çubuğu (RENK / ETİKET satırları), sol çizgili liste satırları, toplu işlem çubuğu ve iki menüsü, çizgiye tıklayınca renk menüsü, yönetim penceresi. Bölüm 5 bunların son halini ve sonradan eklenen iyileştirmeleri (rengin adının metin olarak da yazılması, üç durumlu etiket kutuları) içerir; çelişki varsa bu belge geçerlidir.

## 8. Kullanıcının özellikle kontrol etmesi gereken benim kararlarım

1. Rengin adı satırdaki gri metin satırında da yazılıyor (renk tek başına bilgi taşımasın diye); ayrı bir renkli etiket rozeti **yok**.
2. Toplu "Etiket çıkar" ayrı düğme değil; etiket menüsündeki üç durumlu kutular hem ekler hem çıkarır.
3. Renk ve etiketin adı/rengi geri alınamaz (yalnızca kayıtlara verme işlemleri geri alınır); silme onaylıdır.
4. Renk/etiket/not TXT/SRT/Word çıktısına girmez.
5. Hazır gelen üç renk (Önemli/Yapılacak/Yapıldı) ve 10 tonluk sabit palet; serbest hex yok.
6. Filtre ve sıralama adres çubuğunda saklanır.
7. En çok 10 renk (her ton yalnızca bir renkte), 200 etiket; not 2000 karakter.
8. Birden fazla etiket seçince "ve" çalışır (ikisine birden sahip kayıtlar gelir), renklerde "veya".
9. Notu listeden yalnızca okursun; yazmak ve düzenlemek için kaydı açarsın.
