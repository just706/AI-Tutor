<template>
  <div class="landing">
    <header class="landing-header wrap">
      <RouterLink class="brand" to="/" aria-label="AI Tutor 首页"><img class="brand-mark" src="/logo.svg" alt="" width="38" height="38" /><span>AI Tutor</span></RouterLink>
      <nav aria-label="主导航"><a href="#how">如何学习</a><a href="#tools">学习工具</a><RouterLink to="/login">登录</RouterLink></nav>
      <RouterLink class="header-action" to="/discover">开始探索 <span aria-hidden="true">↗</span></RouterLink>
    </header>

    <main>
      <section class="hero wrap">
        <div class="hero-copy">
          <div class="hero-intro"><span class="intro-line"></span>为好奇心留一个位置</div>
          <h1>把一个问题，<br><span>慢慢学明白。</span></h1>
          <p>从你的问题和资料出发，让学习有迹可循。</p>
          <div class="hero-actions"><RouterLink class="primary" to="/discover">开始探索 <span aria-hidden="true">↗</span></RouterLink><a class="text-link" href="#how">看看如何学习 <span aria-hidden="true">↓</span></a></div>
          <div class="hero-note"><span class="note-icon">✦</span><span>不必急着知道所有答案。<br>先从一个问题开始。</span></div>
        </div>
        <div class="hero-visual" aria-label="教材问答示例">
          <div class="visual-top"><span>学习笔记</span><span>示例内容</span></div>
          <div class="paper">
            <div class="paper-label">今天想弄懂</div>
            <div class="question">ArrayList 的<br>扩容是怎么回事？</div>
            <div class="paper-rule"></div>
            <div class="answer"><span class="answer-symbol">✦</span><div><strong>先从容量开始理解</strong><p>当数组空间不足时，需要创建更大的空间，并把原有元素复制过去。</p></div></div>
            <div class="source"><span>依据教材</span><span>查看引用 ↗</span></div>
          </div>
          <div class="visual-caption"><span>一个问题，一段理解</span><span>AI Tutor / 学习记录</span></div>
          <div class="orbit orbit-a"></div><div class="orbit orbit-b"></div>
        </div>
      </section>

      <section id="how" class="learning-band">
        <div class="wrap band-inner"><p>学习不止于得到答案。</p><h2>从提问，到理解，<br>再到自己解决。</h2><div class="band-copy"><span class="asterisk">✦</span><p>选择一个主题，结合资料提问；再通过讲解、检查和练习，沿着自己的节奏往前走。</p><RouterLink to="/discover">探索学习内容 <span aria-hidden="true">↗</span></RouterLink></div></div>
      </section>

      <section id="tools" class="tools-section wrap">
        <div class="section-heading"><div><p>你的学习，可以从这里展开</p><h2>让知识<br>一点点连起来。</h2></div><p>无论是在读一本教材，还是探索一个新主题，都可以找到适合自己的开始方式。</p></div>
        <div class="tool-list">
          <article><span class="tool-number">01</span><div><h3>带着教材提问</h3><p>上传自己的资料，围绕内容提问，并查看回答引用的来源。</p></div><RouterLink to="/login">进入资料库 <span aria-hidden="true">↗</span></RouterLink></article>
          <article><span class="tool-number">02</span><div><h3>练习与复习</h3><p>通过练习检验理解，回到需要再看一看的知识点。</p></div><RouterLink to="/login">开始学习 <span aria-hidden="true">↗</span></RouterLink></article>
          <article><span class="tool-number">03</span><div><h3>看见知识之间的联系</h3><p>用学习地图与知识图谱，整理一路积累的内容。</p></div><RouterLink to="/discover">浏览学习中心 <span aria-hidden="true">↗</span></RouterLink></article>
        </div>
      </section>
      <section class="closing"><div class="wrap closing-inner"><div><p>你的下一个问题是什么？</p><h2>从好奇开始，<br>按自己的节奏学习。</h2></div><RouterLink class="primary" to="/discover">进入学习中心 <span aria-hidden="true">↗</span></RouterLink></div></section>
    </main>
    <footer class="landing-footer wrap"><RouterLink class="brand" to="/"><img class="brand-mark" src="/logo.svg" alt="" width="38" height="38" /><span>AI Tutor</span></RouterLink><p>一个陪伴你探索知识的学习空间。</p><div><RouterLink to="/discover">学习中心</RouterLink><RouterLink to="/login">登录</RouterLink><a href="https://github.com/just706/AI-Tutor" target="_blank" rel="noopener noreferrer">GitHub</a></div></footer>
  </div>
</template>
<script setup lang="ts">
import { RouterLink } from 'vue-router'
import '../styles/landing.css'
</script>


