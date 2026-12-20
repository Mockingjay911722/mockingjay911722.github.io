---
layout: page
title: Contact
title_zh: 联系
permalink: /contact/
banner: contact
subtitle: "Happy to talk about lensing, PhDs or travel"
subtitle_zh: "欢迎交流弱引力透镜、博士申请或旅行"
---
{% assign a = site.author %}
<p><span class="en">The best way to reach me is by email. I'm happy to talk about weak lensing, PhD opportunities, or travel tips.</span><span class="zh">发邮件是最快联系到我的方式，欢迎交流弱引力透镜、读博机会或旅行见闻。</span></p>

<ul class="contact-list">
  <li><span class="label"><span class="en">Email</span><span class="zh">邮箱</span></span>{% if a.email != "" %}{% assign e = a.email | split: "@" %}<a class="js-email" href="#" data-u="{{ e[0] }}" data-d="{{ e[1] }}">{{ e[0] }} [at] {{ e[1] }}</a>{% else %}<span class="placeholder"><span class="en">coming soon</span><span class="zh">待补充</span></span>{% endif %}</li>
  <li><span class="label">GitHub</span><a href="https://github.com/{{ a.github }}" target="_blank" rel="noopener noreferrer">github.com/{{ a.github }}</a></li>
  <li><span class="label">ORCID</span>{% if a.orcid != "" %}<a href="https://orcid.org/{{ a.orcid }}" target="_blank" rel="noopener noreferrer">{{ a.orcid }}</a>{% else %}<span class="placeholder"><span class="en">coming soon</span><span class="zh">待补充</span></span>{% endif %}</li>
  <li><span class="label">NASA ADS</span>{% if a.ads != "" %}<a href="{{ a.ads }}" target="_blank" rel="noopener noreferrer"><span class="en">publication list</span><span class="zh">论文列表</span></a>{% else %}<span class="placeholder"><span class="en">coming soon</span><span class="zh">待补充</span></span>{% endif %}</li>
  <li><span class="label"><span class="en">Address</span><span class="zh">地址</span></span>Leiden Observatory, Niels Bohrweg 2, 2333 CA Leiden, The Netherlands</li>
</ul>
