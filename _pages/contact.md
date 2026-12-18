---
layout: page
title: Contact
title_zh: 联系
permalink: /contact/
banner: contact
subtitle: "Happy to talk about lensing, PhDs or travel"
subtitle_zh: "欢迎聊透镜、博士申请或旅行"
---
{% assign a = site.author %}
<p><span class="en">The best way to reach me is by email. I'm happy to talk about weak lensing, PhD opportunities, or travel tips.</span><span class="zh">最好通过邮件联系我。欢迎聊弱引力透镜、博士机会或者旅行。</span></p>

<ul class="contact-list">
  <li><span class="label">Email</span>{% if a.email != "" %}{% assign e = a.email | split: "@" %}<a class="js-email" href="#" data-u="{{ e[0] }}" data-d="{{ e[1] }}">{{ e[0] }} [at] {{ e[1] }}</a>{% else %}<span class="placeholder">coming soon</span>{% endif %}</li>
  <li><span class="label">GitHub</span><a href="https://github.com/{{ a.github }}" target="_blank" rel="noopener noreferrer">github.com/{{ a.github }}</a></li>
  <li><span class="label">ORCID</span>{% if a.orcid != "" %}<a href="https://orcid.org/{{ a.orcid }}" target="_blank" rel="noopener noreferrer">{{ a.orcid }}</a>{% else %}<span class="placeholder">coming soon</span>{% endif %}</li>
  <li><span class="label">NASA ADS</span>{% if a.ads != "" %}<a href="{{ a.ads }}" target="_blank" rel="noopener noreferrer">publication list</a>{% else %}<span class="placeholder">coming soon</span>{% endif %}</li>
  <li><span class="label"><span class="en">Address</span><span class="zh">地址</span></span>Leiden Observatory, Niels Bohrweg 2, 2333 CA Leiden, The Netherlands</li>
</ul>
