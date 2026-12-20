---
layout: page
title: Curriculum Vitae
title_zh: 简历
permalink: /cv/
banner: cv
subtitle: "Education, research and skills"
subtitle_zh: "教育背景、科研经历与技能"
---
{% assign cv_file = site.static_files | where: "path", site.cv_pdf | first %}
<p class="cv-download">
{% if cv_file %}<a class="btn" href="{{ site.cv_pdf | relative_url }}" download><span class="en">⬇ Download PDF</span><span class="zh">⬇ 下载 PDF 简历</span></a>
{% else %}<span class="btn disabled" title="Add files/Siquan_Chen_CV.pdf to enable"><span class="en">⬇ PDF coming soon</span><span class="zh">⬇ PDF 即将上线</span></span>{% endif %}
<span class="muted"><span class="en">Last updated Dec 2026</span><span class="zh">更新于 2026 年 12 月</span></span>
</p>

## Education

<div class="cv-item"><span class="when">2026 – 2028 (exp.)</span><div>
<strong>MSc Astronomy</strong> (Cosmology), Leiden Observatory, Leiden University, the Netherlands<br>
<span class="muted">Thesis: weak-lensing higher-order statistics with the scattering transform (FLAMINGO simulations)</span>
</div></div>
<div class="cv-item"><span class="when">2021 – 2025</span><div>
<strong>BSc Applied Mathematics</strong>, University of Liverpool, UK
</div></div>
<div class="cv-item"><span class="when">2022 – 2023</span><div>
<strong>Exchange programme</strong> (Mathematics &amp; Science), Xi'an Jiaotong University, China
</div></div>

## Research experience

<div class="cv-item"><span class="when">2026 – present</span><div>
<strong>Weak-lensing higher-order statistics with the scattering transform</strong> — Leiden Observatory<br>
Morlet-wavelet scattering transform on FLAMINGO weak-lensing maps; HEALPix → flat-sky patches (~0.43′ pixels) with separated PSF, smoothing and wavelet footprints; multi-scale statistics sensitive to non-linear growth and baryonic feedback.
</div></div>
<div class="cv-item"><span class="when">2024; 2025 – present</span><div>
<strong>Surface water coverage of exoplanets</strong> — with Prof. Thijs Kouwenhoven<br>
Numerical hypsographic curves and multi-component Gaussian topography to assess water distribution, carbon-cycle stability and habitability.
</div></div>
<div class="cv-item"><span class="when">Jul 2025</span><div>
<strong>Solar physics research intern</strong> — Chinese Academy of Sciences<br>
Multi-wavelength data analysis; numerical modelling of magnetic reconnection and eruptive plasma dynamics.
</div></div>
<div class="cv-item"><span class="when">2024 – 2025</span><div>
<strong>Stellar population evolution</strong> (BSc thesis) — University of Liverpool, Prof. Thijs Kouwenhoven<br>
Python simulations of stellar populations across cosmic time using an IMF and logarithmic time-stepping.
</div></div>
<div class="cv-item"><span class="when">Summer 2023</span><div>
<strong>Code development for galaxy-cluster cosmology</strong> — with Dr. Denis Tramonte<br>
Forward model of cluster number counts; MCMC inference of Ω<sub>m</sub>, σ<sub>8</sub>, H<sub>0</sub> with emcee and Colossus; posterior contours with getdist.
</div></div>

## Publications &amp; talks

See [Publications]({{ '/publications/' | relative_url }}). First-author paper from the MSc project in preparation.

## Skills

- **Programming:** Python (NumPy, SciPy, Matplotlib, emcee, Colossus, getdist, healpy), LaTeX, Linux / command line
- **Methods:** Bayesian inference and MCMC, scattering transform / higher-order statistics, numerical simulation, maximum-likelihood estimation, rejection sampling
- **Data:** FLAMINGO simulation suite, HEALPix maps, multi-wavelength solar observations

## Other experience

<div class="cv-item"><span class="when">Summer 2022</span><div>
<strong>Data analysis intern</strong> — China Telecom Corp., Ltd.<br>
Statistical analysis; automated daily reporting with Excel macros and pivot tables.
</div></div>

## Service &amp; outreach

- Former member, Student Astronomy Association, Xi'an Jiaotong University

## Languages &amp; interests

- **Languages:** Chinese (native), English (fluent)
- **Interests:** long-distance running, climbing, hiking, piano, language learning
