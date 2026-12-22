import { bootstrapApplication } from '@angular/platform-browser';
import { importProvidersFrom, enableProdMode } from '@angular/core';

import { AppModule } from './app/app.module';
import { AppComponent } from './app/app.component';
import { environment } from './environments/environment';

if (environment.production) {
  enableProdMode();
}

bootstrapApplication(AppComponent, {
  providers: [
    importProvidersFrom(AppModule)
  ]
}).catch(err => {
    // Si el error es por un token inválido (común en librerías JWT),
    // limpiamos el almacenamiento para evitar que el error persista
    // y recargamos la página para que el usuario pueda iniciar sesión de nuevo.
    if (err.name === 'InvalidTokenError' || (err.message && err.message.includes('Invalid token'))) {
      console.warn('Token inválido detectado. Limpiando almacenamiento y recargando...');
      localStorage.clear();
      window.location.reload();
    }
  });
