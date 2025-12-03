<script setup lang="ts"></script>

<template>
  <div class="layout">
    <header class="topbar">
      <nav class="nav">
        <RouterLink to="/inventory">库存</RouterLink>
        <RouterLink to="/items">清单</RouterLink>
      </nav>
    </header>
    <main class="content">
      <RouterView />
    </main>
  </div>
</template>

<style lang="scss" scoped>
.layout {
  max-width: 1440px;
  margin: 0 auto;
  min-height: 100vh;
  display: grid;
  grid-template-rows: min-content 1fr;
  padding-top: 56px;
}
.topbar {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  padding: 0 16px;
  padding-bottom: 0px;
  border-bottom: 1px solid var(--rv-primary);
}
.nav {
  display: flex;
  gap: 0px;
}
.nav a {
  color: var(--rv-text-title);
  background-color: transparent;
  font-size: var(--rv-font3);
  line-height: var(--rv-lheight3);
  padding: 6px 28px;
  text-decoration: none;
  transition: all ease .3s;

  &:hover {
    background-color: var(--rv-primary-hover);
    color: var(--rv-text-inverse);
  }
  + a {
    border-left: 1px solid var(--rv-line);
  }
}
.nav a.router-link-active {
  font-weight: 600;
  background-color: var(--rv-primary);
  color: var(--rv-text-inverse);
}
.content {
  padding: 16px;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden; /* 页面不滚动，交由子页面内部滚动 */
}
</style>
