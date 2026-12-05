---
domain: "workflows"
level: "explorer"
orientation: "Bir iş akışı yöneticisi, dağınık betikleri dizüstü bilgisayarda, üniversite kümesinde ya da bulutta aynı şekilde çalışan ve başkasının seneye yeniden çalıştırabileceği bir hatta dönüştürür. Bu seviye bunun biyoinformatikte neden önemli olduğunu anlatır ve ilk Nextflow hattınızı çalıştırmanızı sağlar."
prerequisites:
  - "Terminalde rahatsınız: cd, ls, bir komutu çalıştırmak"
sections:
  - type: foundations
    resources:
      - id: "ten-simple-rules-for-reproducible-computational-research-195b00"
        title: "Ten Simple Rules for Reproducible Computational Research"
        description: "Kısa ve uygulamaya dönük: her sonucun nasıl üretildiğini kaydedin, elle yapılan adımlardan kaçının, her şeyi sürümleyin. Her kural, bir iş akışı yöneticisinin sizin yerinize çözdüğü bir sorun."
        tag: "Paper"
        url: "https://journals.plos.org/ploscompbiol/article?id=10.1371/journal.pcbi.1003285"
      - id: "the-turing-way-guide-for-reproducible-research-f26070"
        title: "The Turing Way: Guide for Reproducible Research"
        description: "Tekrarlanabilir, yinelenebilir ve sağlam ne demek, oraya hangi alışkanlıklarla varılır: sürüm kontrolü, ortamlar, test. Genel bakışı okuyun, sonra ihtiyacınız olan bölümlere dönün."
        tag: "Reading"
        url: "https://book.the-turing-way.org/reproducible-research/reproducible-research"
      - id: "nextflow-overview-f2c8ab"
        title: "Nextflow overview"
        description: "Temel fikir tek sayfada: işi süreçler (process) yapar, aralarında veriyi kanallar (channel) taşır, neyin paralel çalışabileceğine Nextflow karar verir."
        tag: "Reading"
        url: "https://www.nextflow.io/docs/latest/overview.html"
  - type: toolkit
    resources:
      - id: "hello-nextflow-official-training-00dee1"
        title: "Hello Nextflow (official training)"
        description: "Resmi başlangıç kursu; tarayıcıda çalışan bir ortamda yapılabildiği için hiçbir şey kurmanız gerekmez. 2025 nf-core hackathon'umuzun ilk adımlarının aynısı: Hello World, kanallar, iş akışları, modüller, konteynerler ve yapılandırma."
        tag: "Tutorial"
        url: "https://training.nextflow.io/latest/hello_nextflow/"
      - id: "nf-core-pipelines-208622"
        title: "nf-core pipelines"
        description: "RNA-seq'ten tek hücreye, aynı standartlarla yazılmış yüzü aşkın topluluk hattı. Kendinizinkini yazmadan önce göz atın: ihtiyacınız olan analiz test edilmiş ve belgelenmiş halde zaten var olabilir."
        tag: "Platform"
        url: "https://nf-co.re/pipelines"
---
