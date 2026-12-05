---
domain: "workflows"
level: "explorer"
orientation: "A workflow manager turns a pile of scripts into a pipeline that runs the same way on a laptop, a university cluster or the cloud, and that someone else can rerun next year. This level explains why that matters in bioinformatics and lets you run your first Nextflow pipeline."
prerequisites:
  - "Comfortable in a terminal: cd, ls, running a command"
sections:
  - type: foundations
    resources:
      - id: "ten-simple-rules-for-reproducible-computational-research-195b00"
        title: "Ten Simple Rules for Reproducible Computational Research"
        description: "Short and practical: record how every result was produced, avoid manual steps, version everything. Each rule is a problem a workflow manager solves for you."
        tag: "Paper"
        url: "https://journals.plos.org/ploscompbiol/article?id=10.1371/journal.pcbi.1003285"
      - id: "the-turing-way-guide-for-reproducible-research-f26070"
        title: "The Turing Way: Guide for Reproducible Research"
        description: "What reproducible, replicable and robust mean, and the habits that get you there: version control, environments, testing. Read the overview, then dip into the chapters you need."
        tag: "Reading"
        url: "https://book.the-turing-way.org/reproducible-research/reproducible-research"
      - id: "nextflow-overview-f2c8ab"
        title: "Nextflow overview"
        description: "The core idea in one page: processes do the work, channels carry data between them, and Nextflow decides what can run in parallel."
        tag: "Reading"
        url: "https://www.nextflow.io/docs/latest/overview.html"
  - type: toolkit
    resources:
      - id: "hello-nextflow-official-training-00dee1"
        title: "Hello Nextflow (official training)"
        description: "The official beginner course, runnable in a browser-based environment so you install nothing. It covers the same first steps as our 2025 nf-core hackathon: Hello World, channels, workflows, modules, containers and configuration."
        tag: "Tutorial"
        url: "https://training.nextflow.io/latest/hello_nextflow/"
      - id: "nf-core-pipelines-208622"
        title: "nf-core pipelines"
        description: "Over a hundred community pipelines built to the same standards, from RNA-seq to single-cell. Browse before you write your own: the analysis you need may already exist, tested and documented."
        tag: "Platform"
        url: "https://nf-co.re/pipelines"
---
