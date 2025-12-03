import { createRouter, createWebHashHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  { path: '/', redirect: '/inventory' },
  { path: '/list', redirect: '/inventory' },
  { path: '/inventory', name: 'Inventory', component: () => import('../pages/ListPage.vue') },
  { path: '/items', name: 'ItemsAll', component: () => import('../pages/ItemsTablePage.vue') },
  { path: '/detail/new', name: 'ItemNew', component: () => import('../pages/DetailPage.vue') },
  { path: '/detail/:id', name: 'ItemDetail', component: () => import('../pages/DetailPage.vue'), props: true },
  { path: '/migrate-images', name: 'MigrateImages', component: () => import('../pages/MigrateImagesPage.vue') },
]

export const router = createRouter({
  history: createWebHashHistory(),
  routes,
})
