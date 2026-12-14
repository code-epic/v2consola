---
name: sandra-form-standard
description: Estándar visual y estructural de formularios y modales de Sandra Consola L7 basado en security/user. Úsese al crear o refactorizar formularios, modales de alta/edición, inputs, selectores ng-select y botones de acción para mantener consistencia, compacidad y cumplimiento CSP.
---

# Estándar de Formularios y Modales Sandra (`security/user`)

Este skill define la arquitectura visual, ergonómica y técnica que deben seguir todos los formularios y modales de creación/edición en `v2consola`, tomando como referencia canónica `src/app/main/views/security/user`.

## 1. Principios de Diseño y Compacidad
1. **Inputs sobrios y compactos (no agresivos):**
   - Altura estándar: `38px` (`min-height: 38px`) en `.input-group-pastel` y `.ng-select-group-pastel`.
   - Borde sutil: `1px solid #d8d6de` (en reposo), foco suave `border-color: #7367f0` con `box-shadow: 0 0 0 2px rgba(115, 103, 240, 0.12)`.
   - Radio de esquina: `8px` (evitar redondeados excesivos de `14px+` en inputs).
   - Fondo de icono prepend: `#f8f7fc` sutil con icono Feather de `14px` en `#6e6b7b` / `#7367f0`.
   - Texto del input: `font-size: 0.85rem`, `font-weight: 500`, `color: #334155`.
2. **Etiquetas (`.form-label` / `.form-label-formal`):**
   - `font-size: 0.76rem`, `font-weight: 600`, `color: #475569`, `margin-bottom: 0.3rem`.
   - Asterisco obligatorio `<span class="text-danger">*</span>` únicamente en campos requeridos.
3. **Ahorro de espacio en campos no editables (`id`):**
   - Nunca renderizar un `<input readonly>` ocupando columnas del formulario para IDs autogenerados o inmutables.
   - Mover el `ID` al **encabezado del modal** como píldora/código discreto junto al título (`ID: <code>{{ id }}</code>`), liberando 3–4 columnas para atributos funcionales reales (como `Aplicación`, `Estado`, `Cron`).
4. **Botones de Footer compactos (`.btn-ue-modal`):**
   - Altura máxima: `36px` (`height: 36px`), `padding: 0 1rem`, `border-radius: 8px`, `font-size: 0.82rem`, `font-weight: 600`.
   - Evitar botones gigantes de `44px+` (`.btn-swal-*`) dentro de formularios operativos.
   - Footer limpio (`padding: 0.75rem 1.25rem`, `gap: 0.5rem`), con botón secundario neutro (`Cancelar`) y botón primario (`#6e5fa8` / `#7367f0`).
   - Botón de cierre (`X`) en cabecera: circular/suave `30px × 30px`, borde sutil `#e2e8f0`, hover `#fee2e2` / `#dc2626`.

## 2. Reglas Funcionales Obligatorias
- **Atributo `aplicacion`:** En módulos multi-aplicación (APIs, Funciones, Reglas, Menús), el selector de **Aplicación** debe estar presente y activo tanto en el modal de **Creación** como en el de **Edición**, vinculado directamente al `FormGroup` (`formControlName="aplicacion"`).
- **Cumplimiento CSP:** Evitar atributos `style="..."` inline en plantillas; usar clases SCSS dedicadas.
- **`ng-select` dentro de modales:** Usar `appendTo="body"` cuando el contenedor tenga `overflow` restringido para evitar recortes del dropdown.

## 3. Snippet Canónico SCSS (Inputs y Footer)
```scss
.input-group-pastel {
  display: flex;
  flex-wrap: nowrap;
  align-items: stretch;
  border: 1px solid #d8d6de;
  border-radius: 8px;
  background: #ffffff;
  min-height: 38px;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;

  &:focus-within {
    border-color: #7367f0;
    box-shadow: 0 0 0 2px rgba(115, 103, 240, 0.12);
  }

  .input-group-prepend .input-group-text {
    background: #f8f7fc;
    border: none;
    border-right: 1px solid #ebe9f1;
    color: #6e6b7b;
    padding: 0 0.7rem;
    border-radius: 8px 0 0 8px;
  }

  .form-control {
    border: none;
    background: transparent;
    padding: 0.42rem 0.75rem;
    font-size: 0.85rem;
    font-weight: 500;
    color: #334155;
    height: 36px;
  }
}

.btn-ue-modal {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  height: 36px;
  padding: 0 1rem;
  border-radius: 8px;
  font-size: 0.82rem;
  font-weight: 600;
  border: 1px solid #d8d6de;
  background: #ffffff;
  color: #5e5873;
  cursor: pointer;

  &.primary {
    background: #6e5fa8;
    border-color: #6e5fa8;
    color: #ffffff;
    &:hover:not(:disabled) { background: #5d4f95; }
  }
}
```
